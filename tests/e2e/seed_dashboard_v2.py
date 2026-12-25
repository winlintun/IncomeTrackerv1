import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def seed():
    if os.environ.get('E2E_SEED') != '1':
        raise RuntimeError(
            'Refusing to seed: E2E_SEED=1 is required. Run the Playwright suite with "npm run test:e2e".'
        )

    database_url = (os.environ.get('DATABASE_URL') or '').strip()
    from sqlalchemy.engine import make_url

    try:
        parsed_url = make_url(database_url)
    except Exception as exc:
        raise RuntimeError('Refusing to seed: DATABASE_URL is not a valid SQLite URL.') from exc
    database_file = parsed_url.database
    temporary_e2e_directory = (
        parsed_url.get_backend_name() == 'sqlite'
        and bool(database_file)
        and Path(database_file).resolve().parent.name.startswith('income-tracker-v2-e2e-')
    )
    if not temporary_e2e_directory:
        raise RuntimeError(
            'Refusing to seed: expected a temporary SQLite file inside an income-tracker-v2-e2e-* directory.'
        )

    from app import app, bcrypt
    from models import db, Expense, ExpenseBudget, IncomeRecord, Job, Note, Setting, Target, User

    with app.app_context():
        db.drop_all()
        db.create_all()

        user = User(
            username='e2e',
            password_hash=bcrypt.generate_password_hash('e2e-pass-123').decode('utf-8'),
            role='admin'
        )
        reset_user = User(
            username='resetme',
            password_hash=bcrypt.generate_password_hash('resetme-pass-1').decode('utf-8'),
            role='user'
        )
        db.session.add_all([user, reset_user])
        db.session.add(Setting(key='admin_bootstrap_done', value='1'))
        db.session.commit()

        design = Job(user_id=user.id, name='Freelance Design', hourly_rate=600, hours_per_day=6, color='#1a7458')
        tutoring = Job(user_id=user.id, name='Tutoring', hourly_rate=450, hours_per_day=3, color='#7768c2')
        db.session.add_all([design, tutoring])
        db.session.commit()

        db.session.add_all([
            IncomeRecord(user_id=user.id, job_id=design.id, job_name=design.name, date='2026-12-02', amount=3600),
            IncomeRecord(user_id=user.id, job_id=design.id, job_name=design.name, date='2026-12-16', amount=3600),
            IncomeRecord(user_id=user.id, job_id=tutoring.id, job_name=tutoring.name, date='2026-12-05', amount=1350),
        ])

        db.session.add_all([
            Target(user_id=user.id, month='2026-11', amount=8000, work_days_per_week=5),
            Target(user_id=user.id, month='2026-12', amount=56000, work_days_per_week=5),
            Target(user_id=user.id, month='2027-01', amount=60000, work_days_per_week=5),
        ])

        db.session.add_all([
            Expense(user_id=user.id, date='2026-12-01', amount=14000, description='December rent', tags='home,rent', expense_type='bills'),
            Expense(user_id=user.id, date='2026-12-03', amount=500, description='Team lunch', tags='food,work', expense_type='daily'),
            Expense(user_id=user.id, date='2026-12-04', amount=1200, description='Design tools', tags='tools,work', expense_type='work'),
            Expense(user_id=user.id, date='2026-12-05', amount=800, description='Desk lamp', tags='home', expense_type='one-time'),
        ])

        for expense_type, limit_amount in [
            ('daily', 12000), ('bills', 19000), ('work', 12000), ('one-time', 6500)
        ]:
            db.session.add(ExpenseBudget(
                user_id=user.id, month='2026-12', expense_type=expense_type, limit_amount=limit_amount
            ))

        db.session.add_all([
            Note(user_id=user.id, title='Rate review', content='Review the design retainer in January.', pinned=True),
            Note(user_id=user.id, title='Books to read', content='The Psychology of Money', pinned=False),
        ])
        db.session.commit()


if __name__ == '__main__':
    seed()
    print('seeded dashboard v2 e2e database')
