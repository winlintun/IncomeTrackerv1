import calendar
from datetime import date, datetime, timedelta

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required
from sqlalchemy import func

from models import Expense, IncomeRecord, Job, Note, Target, db
from routes.expenses import build_expense_stats
from validators import _as_float, _valid_date, _valid_month, utcnow

dashboard_bp = Blueprint('dashboard', __name__)

_EPOCH = datetime.min
_NO_TARGET_STATUS = 'no_target'


def _shift_month(month_str, delta):
    year, month = map(int, month_str.split('-'))
    index = year * 12 + (month - 1) + delta
    return f'{index // 12:04d}-{index % 12 + 1:02d}'


def _percent_change(current, previous):
    if previous == 0:
        return 0.0 if current == 0 else None
    return round((current - previous) / previous * 100, 1)


def _income_totals(user_id, month):
    total, count = (
        db.session.query(
            func.coalesce(func.sum(IncomeRecord.amount), 0),
            func.count(IncomeRecord.id)
        )
        .filter(IncomeRecord.user_id == user_id, IncomeRecord.date.startswith(month))
        .one()
    )
    return round(_as_float(total), 2), int(count)


def _expense_total(user_id, month):
    total = (
        db.session.query(func.coalesce(func.sum(Expense.amount), 0))
        .filter(Expense.user_id == user_id, Expense.date.startswith(month))
        .scalar()
    )
    return round(_as_float(total), 2)


def _expense_count(user_id, month):
    return Expense.query.filter(
        Expense.user_id == user_id,
        Expense.date.startswith(month)
    ).count()


def _count_workdays(start_date, end_date, work_days_per_week):
    per_week = _as_float(work_days_per_week)
    if per_week <= 0:
        return 0.0
    per_week = min(per_week, 7.0)
    total = 0.0
    current = start_date
    while current <= end_date:
        total += max(0.0, min(1.0, per_week - current.weekday()))
        current += timedelta(days=1)
    return round(total, 1)


def _build_target(target, earned, month, today):
    year, month_number = map(int, month.split('-'))
    days_in_month = calendar.monthrange(year, month_number)[1]
    today_month = today.strftime('%Y-%m')

    if month == today_month:
        days_elapsed = today.day
    elif month < today_month:
        days_elapsed = days_in_month
    else:
        days_elapsed = 0

    days_remaining = days_in_month - days_elapsed
    expected_percent = round(days_elapsed / days_in_month * 100, 1) if days_in_month else 0.0
    payload = {
        'set': target is not None,
        'id': target.id if target else None,
        'amount': _as_float(target.amount) if target else None,
        'work_days_per_week': target.work_days_per_week if target else None,
        'pacing_unit': 'day',
        'work_days_remaining': None,
        'earned': round(earned, 2),
        'remaining': None,
        'percent': None,
        'status': _NO_TARGET_STATUS,
        'days_in_month': days_in_month,
        'days_elapsed': days_elapsed,
        'days_remaining': days_remaining,
        'expected_percent': expected_percent,
        'projected': None,
        'daily_needed': None,
        'is_achieved': False,
    }
    if target is None:
        return payload

    if target.work_days_per_week is not None and _as_float(target.work_days_per_week) > 0:
        payload['pacing_unit'] = 'workday'
        if month < today_month:
            work_days_remaining = 0.0
        else:
            start_date = today if month == today_month else date(year, month_number, 1)
            end_date = date(year, month_number, days_in_month)
            work_days_remaining = _count_workdays(start_date, end_date, target.work_days_per_week)
        payload['work_days_remaining'] = work_days_remaining

    amount = _as_float(target.amount)
    if amount > 0:
        percent = round(earned / amount * 100, 1)
        remaining = round(max(amount - earned, 0.0), 2)
        achieved = earned >= amount
    else:
        percent = 100.0
        remaining = 0.0
        achieved = True

    if days_elapsed == 0:
        if payload['pacing_unit'] == 'workday':
            slots = payload['work_days_remaining']
        else:
            slots = float(days_in_month)
        daily_needed = round(remaining / slots, 2) if remaining > 0 and slots > 0 else round(remaining, 2)
        if achieved:
            projected = round(earned, 2)
            daily_needed = 0.0
            status = 'achieved'
        else:
            projected = 0.0
            status = 'scheduled'
    elif month < today_month:
        projected = round(earned, 2)
        daily_needed = 0.0
        status = 'achieved' if achieved else 'behind'
    else:
        projected = round(earned / (days_elapsed / days_in_month), 2)
        if remaining <= 0:
            daily_needed = 0.0
        elif payload['pacing_unit'] == 'workday':
            slots = payload['work_days_remaining']
            daily_needed = round(remaining / slots, 2) if slots > 0 else round(remaining, 2)
        elif days_remaining > 0:
            daily_needed = round(remaining / days_remaining, 2)
        else:
            daily_needed = round(remaining, 2)
        if achieved:
            status = 'achieved'
        else:
            pace_gap = percent - expected_percent
            if pace_gap >= 5:
                status = 'ahead'
            elif pace_gap <= -5:
                status = 'behind'
            else:
                status = 'on_track'

    payload.update({
        'remaining': remaining,
        'percent': percent,
        'status': status,
        'projected': projected,
        'daily_needed': daily_needed,
        'is_achieved': achieved,
    })
    return payload


def _build_cashflow(user_id, month, periods=6):
    months = [_shift_month(month, offset) for offset in range(-(periods - 1), 1)]
    start_date = f'{months[0]}-01'
    end_date = f'{_shift_month(month, 1)}-01'

    def totals_by_month(model):
        month_expr = func.substr(model.date, 1, 7)
        rows = (
            db.session.query(month_expr, func.sum(model.amount))
            .filter(model.user_id == user_id, model.date >= start_date, model.date < end_date)
            .group_by(month_expr)
            .all()
        )
        return {row_month: round(_as_float(row_total), 2) for row_month, row_total in rows}

    income_by_month = totals_by_month(IncomeRecord)
    expense_by_month = totals_by_month(Expense)
    cashflow = []
    for item_month in months:
        income = income_by_month.get(item_month, 0.0)
        expenses = expense_by_month.get(item_month, 0.0)
        cashflow.append({
            'month': item_month,
            'income': income,
            'expenses': expenses,
            'net': round(income - expenses, 2)
        })
    return cashflow


def _build_jobs(user_id, month, income_total, jobs):
    income_rows = (
        db.session.query(IncomeRecord.job_id, func.sum(IncomeRecord.amount), func.count(IncomeRecord.id))
        .filter(IncomeRecord.user_id == user_id, IncomeRecord.date.startswith(month))
        .group_by(IncomeRecord.job_id)
        .all()
    )
    totals = {
        job_id: (round(_as_float(total), 2), int(count))
        for job_id, total, count in income_rows
    }
    payload = []
    for job in jobs:
        job_income, entries = totals.get(job.id, (0.0, 0))
        hourly_rate = _as_float(job.hourly_rate)
        hours_per_day = _as_float(job.hours_per_day)
        payload.append({
            'id': job.id,
            'name': job.name,
            'color': job.color or '#176b52',
            'hourly_rate': hourly_rate,
            'hours_per_day': hours_per_day,
            'estimated_daily': round(hourly_rate * hours_per_day, 2),
            'month_income': job_income,
            'month_entries': entries,
            'share_percent': round(job_income / income_total * 100, 1) if income_total > 0 else 0.0,
        })
    payload.sort(key=lambda item: (-item['month_income'], item['name'].lower()))
    return payload


def _build_recent_transactions(user_id, job_colors):
    income_rows = (
        IncomeRecord.query.filter_by(user_id=user_id)
        .order_by(IncomeRecord.date.desc(), IncomeRecord.created_at.desc(), IncomeRecord.id.desc())
        .limit(8)
        .all()
    )
    expense_rows = (
        Expense.query.filter_by(user_id=user_id)
        .order_by(Expense.date.desc(), Expense.created_at.desc(), Expense.id.desc())
        .limit(8)
        .all()
    )

    combined = []
    for record in income_rows:
        combined.append((record.date, record.created_at or _EPOCH, record.id, 'income', record))
    for expense in expense_rows:
        combined.append((expense.date, expense.created_at or _EPOCH, expense.id, 'expense', expense))
    combined.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)

    recent = []
    for _, _, _, kind, item in combined[:8]:
        if kind == 'income':
            recent.append({
                'kind': 'income',
                'id': item.id,
                'date': item.date,
                'amount': _as_float(item.amount),
                'title': item.job_name or 'Income',
                'job_id': item.job_id,
                'job_name': item.job_name,
                'job_color': job_colors.get(item.job_id, '#176b52'),
            })
        else:
            recent.append({
                'kind': 'expense',
                'id': item.id,
                'date': item.date,
                'amount': _as_float(item.amount),
                'title': item.description,
                'description': item.description,
                'expense_type': item.expense_type,
                'tags': item.tags.split(',') if item.tags else [],
            })
    return recent


def _serialize_note(note):
    return {
        'id': note.id,
        'title': note.title,
        'content': note.content,
        'pinned': note.pinned,
        'created_at': note.created_at.isoformat() if note.created_at else None,
        'updated_at': note.updated_at.isoformat() if note.updated_at else None,
    }


@dashboard_bp.route('/api/dashboard/summary')
@login_required
def dashboard_summary():
    month_arg = request.args.get('month') or utcnow().strftime('%Y-%m')
    month = _valid_month(month_arg)
    if not month:
        return jsonify({'error': 'month must be YYYY-MM'}), 400

    today_arg = request.args.get('today')
    if today_arg is not None:
        today_str = _valid_date(today_arg)
        if not today_str:
            return jsonify({'error': 'today must be YYYY-MM-DD'}), 400
    else:
        today_str = utcnow().strftime('%Y-%m-%d')
    today = datetime.strptime(today_str, '%Y-%m-%d').date()

    months_arg = request.args.get('months')
    if months_arg is None:
        periods = 6
    else:
        try:
            periods = int(months_arg)
        except (TypeError, ValueError):
            return jsonify({'error': 'months must be an integer between 1 and 24'}), 400
        if periods < 1 or periods > 24:
            return jsonify({'error': 'months must be an integer between 1 and 24'}), 400

    user_id = current_user.id
    previous_month = _shift_month(month, -1)

    income_total, income_count = _income_totals(user_id, month)
    previous_income, _ = _income_totals(user_id, previous_month)
    expense_stats = build_expense_stats(user_id, month)
    expense_total = expense_stats['monthly_total']
    expense_count = _expense_count(user_id, month)
    previous_expense = _expense_total(user_id, previous_month)
    net_total = round(income_total - expense_total, 2)
    previous_net = round(previous_income - previous_expense, 2)

    budget_limit = 0.0
    budgeted_spend = 0.0
    for item in expense_stats['budgets'].values():
        if item['limit_amount'] is not None:
            budget_limit += item['limit_amount']
            budgeted_spend += item['spent']
    budget_limit = round(budget_limit, 2)
    budgeted_spend = round(budgeted_spend, 2)

    kpis = {
        'income': {
            'total': income_total,
            'count': income_count,
            'previous': previous_income,
            'change_amount': round(income_total - previous_income, 2),
            'delta_percent': _percent_change(income_total, previous_income),
        },
        'expenses': {
            'total': expense_total,
            'count': expense_count,
            'previous': previous_expense,
            'change_amount': round(expense_total - previous_expense, 2),
            'delta_percent': _percent_change(expense_total, previous_expense),
            'budget_limit': budget_limit,
            'budgeted_spend': budgeted_spend,
            'budget_used_percent': round(budgeted_spend / budget_limit * 100, 1) if budget_limit > 0 else None,
        },
        'net': {
            'total': net_total,
            'previous': previous_net,
            'change_amount': round(net_total - previous_net, 2),
            'delta_percent': _percent_change(net_total, previous_net) if previous_net > 0 else None,
            'savings_rate': round(net_total / income_total * 100, 1) if income_total > 0 else None,
        },
    }

    jobs = Job.query.filter_by(user_id=user_id).order_by(Job.id.asc()).all()
    job_colors = {job.id: (job.color or '#176b52') for job in jobs}
    target = Target.query.filter_by(user_id=user_id, month=month).first()
    pinned_notes = (
        Note.query.filter_by(user_id=user_id, pinned=True)
        .order_by(Note.updated_at.desc(), Note.id.desc())
        .limit(3)
        .all()
    )

    return jsonify({
        'month': month,
        'today': today_str,
        'previous_month': previous_month,
        'trend_months': periods,
        'kpis': kpis,
        'target': _build_target(target, income_total, month, today),
        'cashflow': _build_cashflow(user_id, month, periods),
        'expenses': {
            'total': expense_total,
            'by_type': expense_stats['by_type'],
            'by_tag': expense_stats['by_tag'],
            'budgets': expense_stats['budgets'],
        },
        'jobs': _build_jobs(user_id, month, income_total, jobs),
        'recent_transactions': _build_recent_transactions(user_id, job_colors),
        'notes': {
            'total': Note.query.filter_by(user_id=user_id).count(),
            'pinned': [_serialize_note(note) for note in pinned_notes],
        },
    })
