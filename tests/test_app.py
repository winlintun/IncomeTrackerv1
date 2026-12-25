import pytest
import sys
import os
import re

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

TEST_DB = 'sqlite://'
os.environ['DATABASE_URL'] = TEST_DB
os.environ.setdefault('FLASK_ENV', 'development')

from app import app as flask_app, bcrypt
from models import db, User, Job, IncomeRecord, Target, Note, Expense


@pytest.fixture
def app():
    with flask_app.app_context():
        url = str(db.engine.url)
        if 'postgresql' in url or url != TEST_DB:
            raise RuntimeError(f'Refusing to run tests against non-test database: {url}')
    flask_app.config['TESTING'] = True
    flask_app.config['WTF_CSRF_ENABLED'] = False
    flask_app.config['SECRET_KEY'] = 'test-secret'

    with flask_app.app_context():
        db.drop_all()
        db.create_all()
        yield flask_app
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def auth_client(app, client):
    with app.app_context():
        hashed = bcrypt.generate_password_hash('testpass').decode('utf-8')
        user = User(username='testuser', password_hash=hashed, role='user')
        db.session.add(user)
        db.session.commit()
    
    client.post('/api/auth/login', json={'username': 'testuser', 'password': 'testpass'})
    return client


@pytest.fixture
def admin_client(app, client):
    with app.app_context():
        hashed = bcrypt.generate_password_hash('adminpass').decode('utf-8')
        user = User(username='admin', password_hash=hashed, role='admin')
        db.session.add(user)
        mark_bootstrap_done()
        db.session.commit()

    client.post('/api/auth/login', json={'username': 'admin', 'password': 'adminpass'})
    return client


@pytest.fixture
def sample_job(app, auth_client):
    response = auth_client.post('/api/jobs', json={
        'name': 'Test Job',
        'hourly_rate': 200,
        'hours_per_day': 8,
        'color': '#18181b'
    })
    return response.get_json()


def mark_bootstrap_done():
    from models import Setting
    if Setting.query.filter_by(key='admin_bootstrap_done').first() is None:
        db.session.add(Setting(key='admin_bootstrap_done', value='1'))


def issue_reset_token(app, username='alice'):
    """Request a reset as an isolated admin client so the plaintext token comes back."""
    with app.app_context():
        hashed = bcrypt.generate_password_hash('adminpass').decode('utf-8')
        admin = User(username='resetter', password_hash=hashed, role='admin')
        db.session.add(admin)
        mark_bootstrap_done()
        db.session.commit()
    admin_client = app.test_client()
    admin_client.post('/api/auth/login', json={'username': 'resetter', 'password': 'adminpass'})
    response = admin_client.post('/api/auth/forgot-password', json={'username': username})
    return response.get_json()['reset_token']


class TestAuthHardening:
    def test_register_missing_fields_400(self, client):
        assert client.post('/api/auth/register', json={}).status_code == 400
        assert client.post('/api/auth/register', json={'username': 'x'}).status_code == 400

    def test_register_nonstring_username_400(self, client):
        assert client.post('/api/auth/register', json={'username': 123, 'password': 'abc'}).status_code == 400
        assert client.post('/api/auth/register', json={'username': True, 'password': 'abc'}).status_code == 400
        assert client.post('/api/auth/register', json={'username': ['a'], 'password': 'abc'}).status_code == 400

    def test_login_nonstring_username_401(self, client):
        assert client.post('/api/auth/login', json={'username': 123, 'password': 'abc'}).status_code == 401
        assert client.post('/api/auth/login', json={'username': {'u': 1}, 'password': 'abc'}).status_code == 401

    def test_login_missing_fields_401(self, client):
        response = client.post('/api/auth/login', json={})
        assert response.status_code == 401
        assert response.get_json()['error'] == 'Invalid credentials'

    def test_register_long_password_rejected(self, client):
        response = client.post('/api/auth/register', json={'username': 'toolong', 'password': 'a' * 100})
        assert response.status_code == 400

    def test_register_short_password_rejected(self, client):
        response = client.post('/api/auth/register', json={'username': 'shortpass', 'password': 'abc1'})
        assert response.status_code == 400
        assert '6 to 72 bytes' in response.get_json()['error']

    def test_login_long_password_401_not_500(self, client):
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('normalpass').decode('utf-8')
            db.session.add(User(username='short', password_hash=hashed))
            db.session.commit()
        response = client.post('/api/auth/login', json={'username': 'short', 'password': 'a' * 100})
        assert response.status_code == 401

    def test_unauthenticated_api_returns_401_json(self, client):
        response = client.get('/api/jobs')
        assert response.status_code == 401
        assert response.get_json()['error'] == 'Authentication required'

    def test_notes_redirects_to_command_center(self, client):
        response = client.get('/notes')
        assert response.status_code == 302
        assert response.headers['Location'].endswith('/dashboard-v2?view=notes')

    def test_db_health_endpoint(self, client):
        response = client.get('/api/health/db')
        assert response.status_code == 200
        body = response.get_json()
        assert body['status'] == 'ok'
        assert 'dialect' not in body
        assert 'target' not in body

    def test_db_health_endpoint_admin_sees_details(self, admin_client):
        response = admin_client.get('/api/health/db')
        assert response.status_code == 200
        body = response.get_json()
        assert body['status'] == 'ok'
        assert body['dialect'] == 'sqlite'

    def test_reset_password_long_password_400(self, client):
        response = client.post('/api/auth/reset-password', json={
            'username': 'anyone', 'token': 'tok', 'new_password': 'a' * 100})
        assert response.status_code == 400

    def test_forgot_password_malformed_bodies_400(self, client):
        assert client.post('/api/auth/forgot-password', json=[1, 2]).status_code == 400
        assert client.post('/api/auth/forgot-password', json={'username': 123}).status_code == 400

    def test_reset_password_malformed_bodies_400(self, client):
        assert client.post('/api/auth/reset-password', json=[1, 2]).status_code == 400
        assert client.post('/api/auth/reset-password', json={'username': 'u', 'token': 123, 'new_password': 'abcdef'}).status_code == 400

    def test_admin_delete_user_with_notes_and_tokens(self, admin_client):
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            user = User(username='hasnotes', password_hash=hashed)
            db.session.add(user)
            db.session.commit()
            uid = user.id
            db.session.add(Note(user_id=uid, title='t', content='c'))
            from models import PasswordResetToken
            from datetime import datetime
            db.session.add(PasswordResetToken(user_id=uid, token='tok123', expires_at=datetime(2030, 1, 1)))
            db.session.commit()

        response = admin_client.delete(f'/api/admin/users/{uid}')
        assert response.status_code == 200
        with flask_app.app_context():
            from models import PasswordResetToken
            assert db.session.get(User, uid) is None
            assert PasswordResetToken.query.count() == 0
            assert Note.query.count() == 0


class TestAuth:
    def test_forgot_password_unknown_user(self, client):
        response = client.post('/api/auth/forgot-password', json={'username': 'ghost'})
        assert response.status_code == 200
        body = response.get_json()
        assert 'reset_token' not in body
        assert 'administrator' in body['message'].lower()
        assert 'server log' not in body['message'].lower()
        with flask_app.app_context():
            from models import PasswordResetToken
            assert PasswordResetToken.query.count() == 0

    def test_forgot_password_creates_token_and_resets(self, client):
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'oldpass'})

        response = client.post('/api/auth/forgot-password', json={'username': 'alice'})
        assert response.status_code == 200
        assert 'reset_token' not in response.get_json()

        with flask_app.app_context():
            from models import PasswordResetToken
            reset = PasswordResetToken.query.first()
            assert reset is not None
            token = reset.token

        response = client.post('/api/auth/reset-password', json={
            'username': 'alice', 'token': token, 'new_password': 'newpass123'
        })
        assert response.status_code == 400

    def test_reset_password_token_is_stored_hashed(self, client, app):
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'pass123'})
        token = issue_reset_token(app, 'alice')
        with flask_app.app_context():
            from models import PasswordResetToken
            stored = PasswordResetToken.query.first().token
            assert stored != token
            assert len(stored) == 64

    def test_reset_password_invalid_token(self, client):
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'pass123'})
        response = client.post('/api/auth/reset-password', json={
            'username': 'alice', 'token': 'bogus', 'new_password': 'newpass123'
        })
        assert response.status_code == 400

    def test_reset_password_token_reuse_rejected(self, client, app):
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'pass123'})
        token = issue_reset_token(app, 'alice')
        client.post('/api/auth/reset-password', json={'username': 'alice', 'token': token, 'new_password': 'newpass1'})
        response = client.post('/api/auth/reset-password', json={'username': 'alice', 'token': token, 'new_password': 'newpass2'})
        assert response.status_code == 400

    def test_reset_password_short_password_rejected(self, client, app):
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'pass123'})
        token = issue_reset_token(app, 'alice')
        response = client.post('/api/auth/reset-password', json={'username': 'alice', 'token': token, 'new_password': 'abc'})
        assert response.status_code == 400

    def test_reset_password_username_mismatch_rejected(self, client, app):
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'pass123'})
        token = issue_reset_token(app, 'alice')
        response = client.post('/api/auth/reset-password', json={'username': 'eve', 'token': token, 'new_password': 'hack123'})
        assert response.status_code == 400

    def test_forgot_password_admin_gets_token_in_response(self, admin_client):
        client = admin_client
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('userpass').decode('utf-8')
            user = User(username='bob', password_hash=hashed, role='user')
            db.session.add(user)
            db.session.commit()

        response = client.post('/api/auth/forgot-password', json={'username': 'bob'})
        assert response.status_code == 200
        assert response.get_json()['reset_token']

    def test_forgot_password_non_admin_gets_no_token(self, auth_client):
        response = auth_client.post('/api/auth/forgot-password', json={'username': 'testuser'})
        assert response.status_code == 200
        assert 'reset_token' not in response.get_json()

    def test_forgot_password_expires(self, client, app):
        from datetime import datetime
        client.post('/api/auth/register', json={'username': 'alice', 'password': 'pass123'})
        token = issue_reset_token(app, 'alice')
        with flask_app.app_context():
            from models import PasswordResetToken
            reset = PasswordResetToken.query.first()
            reset.expires_at = datetime(2020, 1, 1)
            db.session.commit()
        response = client.post('/api/auth/reset-password', json={'username': 'alice', 'token': token, 'new_password': 'newpass1'})
        assert response.status_code == 400

    def test_register_success(self, client):
        response = client.post('/api/auth/register', json={
            'username': 'newuser',
            'password': 'password123'
        })
        assert response.status_code == 201
        assert response.get_json()['message'] == 'User created successfully'
    
    def test_register_duplicate_username(self, client):
        client.post('/api/auth/register', json={'username': 'testuser', 'password': 'pass1234'})
        response = client.post('/api/auth/register', json={
            'username': 'testuser',
            'password': 'pass1234'
        })
        assert response.status_code == 400
        assert 'Username already exists' in response.get_json()['error']
    
    def test_first_user_is_admin(self, client):
        response = client.post('/api/auth/register', json={
            'username': 'first',
            'password': 'pass1234'
        })
        assert response.status_code == 201
        with flask_app.app_context():
            user = User.query.filter_by(username='first').first()
            assert user.role == 'admin'
    
    def test_login_success(self, client):
        client.post('/api/auth/register', json={'username': 'user1', 'password': 'pass1234'})
        response = client.post('/api/auth/login', json={
            'username': 'user1',
            'password': 'pass1234'
        })
        assert response.status_code == 200
        data = response.get_json()
        assert data['username'] == 'user1'

    def test_login_username_is_case_insensitive(self, client):
        client.post('/api/auth/register', json={'username': 'CaseUser', 'password': 'pass1234'})
        response = client.post('/api/auth/login', json={'username': 'caseuser', 'password': 'pass1234'})
        assert response.status_code == 200
        assert response.get_json()['username'] == 'CaseUser'

    def test_login_username_unicode_case_insensitive(self, client):
        client.post('/api/auth/register', json={'username': 'Änne', 'password': 'pass1234'})
        for username in ('Änne', 'änne', 'ÄNNE'):
            response = client.post('/api/auth/login', json={'username': username, 'password': 'pass1234'})
            assert response.status_code == 200
            assert response.get_json()['username'] == 'Änne'

    def test_forgot_and_reset_password_username_is_case_insensitive(self, client, app):
        client.post('/api/auth/register', json={'username': 'CaseUser', 'password': 'pass1234'})
        client.post('/api/auth/forgot-password', json={'username': 'caseuser'})
        with flask_app.app_context():
            from models import PasswordResetToken
            assert PasswordResetToken.query.first() is not None
        token = issue_reset_token(app, 'CaseUser')
        response = client.post('/api/auth/reset-password', json={
            'username': 'CASEUSER', 'token': token, 'new_password': 'newpass123'})
        assert response.status_code == 200
        assert client.post('/api/auth/login', json={
            'username': 'CaseUser', 'password': 'newpass123'}).status_code == 200

    def test_login_password_is_case_sensitive(self, client):
        client.post('/api/auth/register', json={'username': 'casepass', 'password': 'Pass1234'})
        response = client.post('/api/auth/login', json={'username': 'casepass', 'password': 'pass1234'})
        assert response.status_code == 401

    def test_register_rejects_case_variant_duplicate(self, client):
        client.post('/api/auth/register', json={'username': 'CaseUser', 'password': 'pass1234'})
        response = client.post('/api/auth/register', json={'username': 'caseuser', 'password': 'pass1234'})
        assert response.status_code == 400
        assert 'Username already exists' in response.get_json()['error']
    
    def test_login_invalid_credentials(self, client):
        client.post('/api/auth/register', json={'username': 'user2', 'password': 'pass1234'})
        response = client.post('/api/auth/login', json={
            'username': 'user2',
            'password': 'wrongpass'
        })
        assert response.status_code == 401
    
    def test_logout(self, auth_client):
        response = auth_client.post('/api/auth/logout')
        assert response.status_code == 200
        assert response.get_json()['message'] == 'Logged out'

    def test_logout_via_get_is_rejected(self, auth_client):
        response = auth_client.get('/api/auth/logout')
        assert response.status_code == 405
    
    def test_me_authenticated(self, auth_client):
        response = auth_client.get('/api/auth/me')
        assert response.status_code == 200
        assert response.get_json()['username'] == 'testuser'
    
    def test_me_unauthenticated(self, client):
        response = client.get('/api/auth/me')
        assert response.status_code == 200
        assert response.get_json() is None


class TestJobs:
    def test_create_job(self, auth_client):
        response = auth_client.post('/api/jobs', json={
            'name': 'Freelance',
            'hourly_rate': 300,
            'hours_per_day': 6,
            'color': '#10b981'
        })
        assert response.status_code == 201
        data = response.get_json()
        assert data['name'] == 'Freelance'
        assert data['hourly_rate'] == 300.0
    
    def test_create_job_invalid_rate(self, auth_client):
        response = auth_client.post('/api/jobs', json={
            'name': 'Job',
            'hourly_rate': 'invalid',
            'hours_per_day': 8
        })
        assert response.status_code == 400
    
    def test_get_jobs(self, auth_client, sample_job):
        response = auth_client.get('/api/jobs')
        assert response.status_code == 200
        jobs = response.get_json()
        assert len(jobs) >= 1
    
    def test_update_job(self, auth_client, sample_job):
        job_id = sample_job['id']
        response = auth_client.put(f'/api/jobs/{job_id}', json={
            'name': 'Updated Job',
            'hourly_rate': 250
        })
        assert response.status_code == 200
        assert response.get_json()['name'] == 'Updated Job'
        assert response.get_json()['hourly_rate'] == 250.0
    
    def test_delete_job(self, auth_client, sample_job):
        job_id = sample_job['id']
        response = auth_client.delete(f'/api/jobs/{job_id}')
        assert response.status_code == 200
        assert response.get_json()['message'] == 'Job deleted'
    
    def test_jobs_isolated_by_user(self, client):
        client.post('/api/auth/register', json={'username': 'user1', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'user1', 'password': 'pass1234'})
        client.post('/api/jobs', json={
            'name': 'User1 Job',
            'hourly_rate': 100,
            'hours_per_day': 8,
            'color': '#18181b'
        })
        
        client.post('/api/auth/register', json={'username': 'user2', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'user2', 'password': 'pass1234'})
        response = client.get('/api/jobs')
        jobs = response.get_json()
        assert all(j['name'] != 'User1 Job' for j in jobs)


class TestIncome:
    def test_create_income_auto_amount(self, auth_client, sample_job):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'],
            'date': '2026-04-09',
            'amount': 0
        })
        assert response.status_code == 201
        data = response.get_json()
        assert data['amount'] == 1600.0
    
    def test_create_income_manual_amount(self, auth_client, sample_job):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'],
            'date': '2026-04-09',
            'amount': 500
        })
        assert response.status_code == 201
        assert response.get_json()['amount'] == 500.0
    
    def test_create_income_invalid_job(self, auth_client):
        response = auth_client.post('/api/income', json={
            'job_id': 9999,
            'date': '2026-04-09',
            'amount': 100
        })
        assert response.status_code == 400
        assert 'Job not found' in response.get_json()['error']
    
    def test_create_income_invalid_amount(self, auth_client, sample_job):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'],
            'date': '2026-04-09',
            'amount': 'invalid'
        })
        assert response.status_code == 400
    
    def test_get_income(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'],
            'date': '2026-04-09',
            'amount': 100
        })
        response = auth_client.get('/api/income')
        assert response.status_code == 200
        assert len(response.get_json()) >= 1
    
    def test_delete_income(self, auth_client, sample_job):
        create_response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'],
            'date': '2026-04-09',
            'amount': 100
        })
        record_id = create_response.get_json()['id']
        response = auth_client.delete(f'/api/income/{record_id}')
        assert response.status_code == 200

    def test_update_income(self, auth_client, sample_job):
        create_response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'],
            'date': '2026-04-09',
            'amount': 100
        })
        record_id = create_response.get_json()['id']
        response = auth_client.put(f'/api/income/{record_id}', json={
            'job_id': sample_job['id'],
            'date': '2026-04-15',
            'amount': 200
        })
        assert response.status_code == 200
        data = response.get_json()
        assert data['amount'] == 200.0
        assert data['date'] == '2026-04-15'


class TestTargets:
    def test_create_target(self, auth_client):
        response = auth_client.post('/api/targets', json={
            'month': '2026-04',
            'amount': 50000,
            'work_days_per_week': 5
        })
        assert response.status_code == 200
        data = response.get_json()
        assert data['amount'] == 50000
        assert data['work_days_per_week'] == 5.0
    
    def test_update_existing_target(self, auth_client):
        auth_client.post('/api/targets', json={'month': '2026-04', 'amount': 40000})
        response = auth_client.post('/api/targets', json={
            'month': '2026-04',
            'amount': 60000,
            'work_days_per_week': 6
        })
        assert response.status_code == 200
        data = response.get_json()
        assert data['amount'] == 60000
        assert data['work_days_per_week'] == 6.0
    
    def test_get_targets(self, auth_client):
        auth_client.post('/api/targets', json={'month': '2026-04', 'amount': 50000})
        response = auth_client.get('/api/targets')
        assert response.status_code == 200
        assert len(response.get_json()) >= 1
    
    def test_target_work_days_optional(self, auth_client):
        response = auth_client.post('/api/targets', json={
            'month': '2026-04',
            'amount': 50000
        })
        assert response.status_code == 200
        assert response.get_json()['work_days_per_week'] is None


class TestNotes:
    def test_create_note(self, auth_client):
        response = auth_client.post('/api/notes', json={
            'title': 'Test Note',
            'content': 'Note content here',
            'pinned': False
        })
        assert response.status_code == 201
        data = response.get_json()
        assert data['title'] == 'Test Note'
        assert data['content'] == 'Note content here'
    
    def test_get_notes(self, auth_client):
        auth_client.post('/api/notes', json={'title': 'Note 1', 'content': 'Content'})
        auth_client.post('/api/notes', json={'title': 'Note 2', 'content': 'Content 2', 'pinned': True})
        response = auth_client.get('/api/notes')
        assert response.status_code == 200
        notes = response.get_json()
        assert len(notes) >= 2
        assert notes[0]['pinned'] == True
    
    def test_update_note(self, auth_client):
        create_response = auth_client.post('/api/notes', json={'title': 'Original', 'content': 'Content'})
        note_id = create_response.get_json()['id']
        response = auth_client.put(f'/api/notes/{note_id}', json={
            'title': 'Updated',
            'content': 'New content'
        })
        assert response.status_code == 200
        assert response.get_json()['title'] == 'Updated'
    
    def test_toggle_pin(self, auth_client):
        create_response = auth_client.post('/api/notes', json={'title': 'Note', 'content': 'Content'})
        note_id = create_response.get_json()['id']
        response = auth_client.put(f'/api/notes/{note_id}', json={'pinned': True})
        assert response.status_code == 200
        assert response.get_json()['pinned'] == True
    
    def test_delete_note(self, auth_client):
        create_response = auth_client.post('/api/notes', json={'title': 'To Delete', 'content': 'Content'})
        note_id = create_response.get_json()['id']
        response = auth_client.delete(f'/api/notes/{note_id}')
        assert response.status_code == 200
    
    def test_notes_isolated_by_user(self, client):
        client.post('/api/auth/register', json={'username': 'user1', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'user1', 'password': 'pass1234'})
        client.post('/api/notes', json={'title': 'User1 Private Note', 'content': 'Secret'})
        
        client.post('/api/auth/register', json={'username': 'user2', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'user2', 'password': 'pass1234'})
        response = client.get('/api/notes')
        notes = response.get_json()
        assert all(n['title'] != 'User1 Private Note' for n in notes)


class TestExpenses:
    def test_create_expense(self, auth_client):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 150,
            'description': 'Groceries',
            'tags': ['food', 'monthly'],
            'expense_type': 'daily'
        })
        assert response.status_code == 201
        data = response.get_json()
        assert data['amount'] == 150.0
        assert data['tags'] == ['food', 'monthly']
    
    def test_create_expense_invalid_amount(self, auth_client):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 'invalid',
            'description': 'Test'
        })
        assert response.status_code == 400
    
    def test_get_expenses(self, auth_client):
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 100,
            'description': 'Test'
        })
        response = auth_client.get('/api/expenses')
        assert response.status_code == 200
        assert len(response.get_json()) >= 1
    
    def test_update_expense(self, auth_client):
        create_response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 100,
            'description': 'Original'
        })
        expense_id = create_response.get_json()['id']
        response = auth_client.put(f'/api/expenses/{expense_id}', json={
            'amount': 200,
            'tags': ['updated']
        })
        assert response.status_code == 200
        assert response.get_json()['amount'] == 200.0
        assert response.get_json()['tags'] == ['updated']
    
    def test_delete_expense(self, auth_client):
        create_response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 100,
            'description': 'To Delete'
        })
        expense_id = create_response.get_json()['id']
        response = auth_client.delete(f'/api/expenses/{expense_id}')
        assert response.status_code == 200
    
    def test_expense_stats(self, auth_client):
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 100,
            'description': 'Food',
            'expense_type': 'daily'
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 50,
            'description': 'Bill',
            'expense_type': 'bills'
        })
        response = auth_client.get('/api/expenses/stats')
        assert response.status_code == 200
        data = response.get_json()
        assert 'monthly_total' in data
        assert 'by_type' in data


class TestAdmin:
    def test_admin_users_access(self, admin_client):
        response = admin_client.get('/api/admin/users')
        assert response.status_code == 200
        assert isinstance(response.get_json(), list)
    
    def test_admin_stats_access(self, admin_client):
        response = admin_client.get('/api/admin/stats')
        assert response.status_code == 200
        data = response.get_json()
        assert 'total_users' in data
        assert 'total_jobs' in data
    
    def test_non_admin_denied(self, auth_client):
        response = auth_client.get('/api/admin/users')
        assert response.status_code == 403
    
    def test_update_user_role(self, admin_client):
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('hashpass').decode('utf-8')
            user = User(username='regular', password_hash=hashed, role='user')
            db.session.add(user)
            db.session.commit()
            user_id = user.id
        
        response = admin_client.put(f'/api/admin/users/{user_id}', json={'role': 'user'})
        assert response.status_code == 200
        assert response.get_json()['role'] == 'user'
    
    def test_cannot_remove_last_admin(self, admin_client):
        with flask_app.app_context():
            admin_user = User.query.filter_by(role='admin').first()
            admin_id = admin_user.id
        
        response = admin_client.delete(f'/api/admin/users/{admin_id}')
        assert response.status_code == 400
        assert 'last admin' in response.get_json()['error'].lower()
    
    def test_only_one_admin(self, admin_client):
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('hashpass').decode('utf-8')
            user = User(username='newadmin', password_hash=hashed, role='user')
            db.session.add(user)
            db.session.commit()
            user_id = user.id
        
        response = admin_client.put(f'/api/admin/users/{user_id}', json={'role': 'admin'})
        assert response.status_code == 400
        assert 'one admin' in response.get_json()['error'].lower()


class TestSecurity:
    def test_unauthenticated_job_access(self, client):
        response = client.get('/api/jobs')
        assert response.status_code in [302, 401]
    
    def test_unauthenticated_income_access(self, client):
        response = client.get('/api/income')
        assert response.status_code in [302, 401]
    
    def test_unauthenticated_target_access(self, client):
        response = client.get('/api/targets')
        assert response.status_code in [302, 401]
    
    def test_unauthenticated_notes_access(self, client):
        response = client.get('/api/notes')
        assert response.status_code in [302, 401]
    
    def test_unauthenticated_expenses_access(self, client):
        response = client.get('/api/expenses')
        assert response.status_code in [302, 401]
    
    def test_user_cannot_access_other_user_data(self, auth_client, client):
        auth_client.post('/api/jobs', json={
            'name': 'Private Job',
            'hourly_rate': 100,
            'hours_per_day': 8,
            'color': '#18181b'
        })
        
        client.post('/api/auth/register', json={'username': 'other', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'other', 'password': 'pass1234'})
        response = client.get('/api/jobs')
        jobs = response.get_json()
        assert all(j['name'] != 'Private Job' for j in jobs)


class TestTargetIntegrity:
    def test_target_unique_constraint_exists(self, app):
        from sqlalchemy import inspect
        with app.app_context():
            constraints = inspect(db.engine).get_unique_constraints('target')
            names = [c['name'] for c in constraints]
            indexes = [i['name'] for i in inspect(db.engine).get_indexes('target')]
            assert 'uq_target_user_month' in names or 'uq_target_user_month' in indexes

    def test_duplicate_target_month_is_rejected(self, auth_client):
        auth_client.post('/api/targets', json={'month': '2026-04', 'amount': 100})
        response = auth_client.post('/api/targets', json={'month': '2026-04', 'amount': 200})
        assert response.status_code == 200
        with flask_app.app_context():
            assert Target.query.filter_by(month='2026-04').count() == 1

    def test_target_update_preserves_work_days(self, auth_client):
        auth_client.post('/api/targets', json={'month': '2026-05', 'amount': 100, 'work_days_per_week': 5})
        auth_client.post('/api/targets', json={'month': '2026-05', 'amount': 200})
        with flask_app.app_context():
            target = Target.query.filter_by(month='2026-05').first()
            assert target.amount == 200.0
            assert target.work_days_per_week == 5.0


class TestExpenseStatsValidation:
    @pytest.mark.parametrize('bad', ['2026-13', '2026-00', 'not-a-month', '202604'])
    def test_invalid_month_rejected(self, auth_client, bad):
        response = auth_client.get(f'/api/expenses/stats?month={bad}')
        assert response.status_code == 400, response.get_data(as_text=True)

    def test_empty_month_falls_back_to_current_month(self, auth_client):
        response = auth_client.get('/api/expenses/stats?month=')
        assert response.status_code == 200
        from validators import utcnow
        assert response.get_json()['month'] == utcnow().strftime('%Y-%m')

    def test_valid_month_accepted(self, auth_client):
        response = auth_client.get('/api/expenses/stats?month=2026-04')
        assert response.status_code == 200

    def test_invalid_expense_type_rejected(self, auth_client):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x',
            'expense_type': '<script>alert(1)</script>'
        })
        assert response.status_code == 400
        assert response.get_json()['error'] == 'Invalid expense_type'

    @pytest.mark.parametrize('good', ['daily', 'bills', 'work', 'one-time'])
    def test_valid_expense_types_accepted(self, auth_client, good):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x', 'expense_type': good
        })
        assert response.status_code == 201
        assert response.get_json()['expense_type'] == good


class TestExpenseBudgets:
    def test_budgets_require_auth(self, client):
        assert client.get('/api/expenses/budgets').status_code == 401
        assert client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 100
        }).status_code == 401
        assert client.delete('/api/expenses/budgets/1').status_code == 401

    def test_create_budget(self, auth_client):
        response = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 5000
        })
        assert response.status_code == 200
        data = response.get_json()
        assert data['month'] == '2026-04'
        assert data['expense_type'] == 'daily'
        assert data['limit_amount'] == 5000.0
        assert 'id' in data

    def test_upsert_budget_does_not_duplicate(self, auth_client, app):
        first = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 5000
        })
        second = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 8000
        })
        assert first.get_json()['id'] == second.get_json()['id']
        assert second.get_json()['limit_amount'] == 8000.0
        budgets = auth_client.get('/api/expenses/budgets?month=2026-04').get_json()
        assert len(budgets) == 1

    def test_same_month_different_types_allowed(self, auth_client):
        for expense_type in ['daily', 'bills', 'work', 'one-time']:
            response = auth_client.post('/api/expenses/budgets', json={
                'month': '2026-04', 'expense_type': expense_type, 'limit_amount': 1000
            })
            assert response.status_code == 200
        budgets = auth_client.get('/api/expenses/budgets?month=2026-04').get_json()
        assert len(budgets) == 4

    def test_create_budget_invalid_month(self, auth_client):
        response = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-13', 'expense_type': 'daily', 'limit_amount': 100
        })
        assert response.status_code == 400

    def test_create_budget_invalid_type(self, auth_client):
        response = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'luxury', 'limit_amount': 100
        })
        assert response.status_code == 400
        assert response.get_json()['error'] == 'Invalid expense_type'

    @pytest.mark.parametrize('bad', [[], {}, 5, None])
    def test_expense_type_non_string_returns_400(self, auth_client, bad):
        budget_res = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': bad, 'limit_amount': 100
        })
        assert budget_res.status_code == 400
        create_res = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x', 'expense_type': bad
        })
        assert create_res.status_code == 400
        expense_id = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x'
        }).get_json()['id']
        update_res = auth_client.put(f'/api/expenses/{expense_id}', json={'expense_type': bad})
        assert update_res.status_code == 400

    @pytest.mark.parametrize('bad', ['abc', -5, None, True])
    def test_create_budget_invalid_limit(self, auth_client, bad):
        response = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': bad
        })
        assert response.status_code == 400

    def test_get_budgets_month_filter(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        })
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-05', 'expense_type': 'daily', 'limit_amount': 2000
        })
        all_budgets = auth_client.get('/api/expenses/budgets').get_json()
        assert len(all_budgets) == 2
        april = auth_client.get('/api/expenses/budgets?month=2026-04').get_json()
        assert len(april) == 1
        assert april[0]['limit_amount'] == 1000.0

    def test_get_budgets_invalid_month_filter(self, auth_client):
        response = auth_client.get('/api/expenses/budgets?month=bad')
        assert response.status_code == 400

    def test_get_budgets_empty_month_returns_all(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        })
        response = auth_client.get('/api/expenses/budgets?month=')
        assert response.status_code == 200
        assert len(response.get_json()) == 1

    def test_stats_denormal_limit_no_infinite_percent(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1e-320
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x', 'expense_type': 'daily'
        })
        response = auth_client.get('/api/expenses/stats?month=2026-04')
        assert response.status_code == 200
        data = response.get_json()
        assert data['budgets']['daily']['percent'] is None
        assert data['budgets']['daily']['status'] == 'over'
        assert 'Infinity' not in response.get_data(as_text=True)

    def test_delete_budget(self, auth_client):
        budget_id = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        }).get_json()['id']
        response = auth_client.delete(f'/api/expenses/budgets/{budget_id}')
        assert response.status_code == 200
        assert auth_client.get('/api/expenses/budgets').get_json() == []

    def test_budgets_isolated_per_user(self, auth_client, client):
        budget_id = auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        }).get_json()['id']
        client.post('/api/auth/register', json={'username': 'intruder', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'intruder', 'password': 'pass1234'})
        assert client.get('/api/expenses/budgets').get_json() == []
        assert client.delete(f'/api/expenses/budgets/{budget_id}').status_code == 404
        assert client.get('/api/expenses/budgets?month=2026-04').get_json() == []

    def test_stats_budget_statuses(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        })
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'bills', 'limit_amount': 1000
        })
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'work', 'limit_amount': 1000
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 500, 'description': 'ok', 'expense_type': 'daily'
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 850, 'description': 'warn', 'expense_type': 'bills'
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 1200, 'description': 'over', 'expense_type': 'work'
        })
        data = auth_client.get('/api/expenses/stats?month=2026-04').get_json()
        assert data['month'] == '2026-04'
        budgets = data['budgets']
        assert budgets['daily']['status'] == 'ok'
        assert budgets['daily']['limit_amount'] == 1000.0
        assert budgets['daily']['spent'] == 500.0
        assert budgets['daily']['remaining'] == 500.0
        assert budgets['daily']['percent'] == 50.0
        assert budgets['bills']['status'] == 'warning'
        assert budgets['work']['status'] == 'over'
        assert budgets['work']['remaining'] == -200.0
        assert budgets['one-time']['status'] == 'unset'
        assert budgets['one-time']['limit_amount'] is None
        assert budgets['one-time']['spent'] == 0

    def test_stats_zero_limit_budget(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 0
        })
        data = auth_client.get('/api/expenses/stats?month=2026-04').get_json()
        assert data['budgets']['daily']['status'] == 'ok'
        assert data['budgets']['daily']['percent'] is None
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x', 'expense_type': 'daily'
        })
        data = auth_client.get('/api/expenses/stats?month=2026-04').get_json()
        assert data['budgets']['daily']['status'] == 'over'

    def test_stats_budget_scoped_to_month(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-05', 'expense_type': 'daily', 'limit_amount': 1000
        })
        data = auth_client.get('/api/expenses/stats?month=2026-04').get_json()
        assert data['budgets']['daily']['status'] == 'unset'


class TestJobEditFlow:
    def test_show_job_modal_receives_numeric_id(self, app):
        """The edit button passes job.id; showJobModal must match it against state.jobs."""
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, 'static', 'js', 'app.js'), encoding='utf-8') as fh:
            script = fh.read()
        assert 'state.jobs.find(j => j.id === Number(jobId))' in script

    def test_job_rename_updates_existing_income_snapshots(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': 100
        })
        response = auth_client.put(f'/api/jobs/{sample_job["id"]}', json={'name': 'Fresh Name'})
        assert response.status_code == 200
        records = auth_client.get('/api/income').get_json()
        assert records[0]['job_name'] == 'Fresh Name'

    def test_job_update_via_api(self, auth_client, sample_job):
        response = auth_client.put(f'/api/jobs/{sample_job["id"]}', json={
            'name': 'Renamed Job', 'hourly_rate': 300, 'hours_per_day': 5
        })
        assert response.status_code == 200
        assert response.get_json()['name'] == 'Renamed Job'
        assert response.get_json()['hourly_rate'] == 300.0


class TestNotesPage:
    def test_notes_page_redirects_to_command_center(self, auth_client):
        response = auth_client.get('/notes')
        assert response.status_code == 302
        assert response.headers['Location'].endswith('/dashboard-v2?view=notes')


class TestDashboard:
    def test_root_redirects_to_command_center(self, client):
        response = client.get('/')
        assert response.status_code == 302
        assert response.headers['Location'].endswith('/dashboard-v2')

    def test_classic_console_accessible(self, client):
        response = client.get('/classic')
        assert response.status_code == 200
        assert b'IncomeTracker' in response.data


class TestCrossUserJobIsolation:
    """Regression tests for the cross-tenant Job IDOR (C1/C2)."""

    @pytest.fixture
    def other_user_job(self, app):
        with app.app_context():
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            other = User(username='otheruser', password_hash=hashed, role='user')
            db.session.add(other)
            db.session.commit()
            job = Job(name='OtherSecretJob', hourly_rate=999, hours_per_day=8,
                      color='#18181b', user_id=other.id)
            db.session.add(job)
            db.session.commit()
            return job.id

    def test_cannot_create_income_against_other_users_job(self, auth_client, other_user_job):
        response = auth_client.post('/api/income', json={
            'job_id': other_user_job, 'date': '2026-04-09', 'amount': 5
        })
        assert response.status_code == 400
        assert response.get_json()['error'] == 'Job not found'
        assert 'OtherSecretJob' not in response.get_data(as_text=True)

    def test_cannot_repoint_income_at_other_users_job(self, auth_client, sample_job, other_user_job):
        create = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': 5
        })
        record_id = create.get_json()['id']
        response = auth_client.put(f'/api/income/{record_id}', json={
            'job_id': other_user_job, 'date': '2026-04-10', 'amount': 7
        })
        assert response.status_code == 400
        assert 'OtherSecretJob' not in response.get_data(as_text=True)

    def test_auto_amount_does_not_leak_other_users_rate(self, auth_client, other_user_job):
        response = auth_client.post('/api/income', json={
            'job_id': other_user_job, 'date': '2026-04-09', 'amount': 0
        })
        assert response.status_code == 400
        assert '7992' not in response.get_data(as_text=True)


class TestIncomeItemGet:
    def test_get_income_item_returns_200(self, auth_client, sample_job):
        create = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': 100
        })
        record_id = create.get_json()['id']
        response = auth_client.get(f'/api/income/{record_id}')
        assert response.status_code == 200
        assert response.get_json()['id'] == record_id

    def test_get_income_item_other_user_404(self, auth_client, client):
        job = auth_client.post('/api/jobs', json={
            'name': 'Mine', 'hourly_rate': 10, 'hours_per_day': 1
        }).get_json()
        create = auth_client.post('/api/income', json={
            'job_id': job['id'], 'date': '2026-04-09', 'amount': 100
        })
        record_id = create.get_json()['id']

        client.post('/api/auth/register', json={'username': 'intruder', 'password': 'pass1234'})
        client.post('/api/auth/login', json={'username': 'intruder', 'password': 'pass1234'})
        assert client.get(f'/api/income/{record_id}').status_code == 404


class TestMalformedBodies:
    """Every mutating endpoint must answer 400, never 500 (M1-M3)."""

    ENDPOINTS = [
        ('post', '/api/jobs', {}),
        ('post', '/api/income', {}),
        ('post', '/api/targets', {}),
        ('post', '/api/expenses', {}),
        ('post', '/api/notes', {}),
        ('post', '/api/auth/register', {}),
    ]

    @pytest.mark.parametrize('method,path,payload', ENDPOINTS)
    def test_missing_body_returns_400(self, auth_client, method, path, payload):
        response = getattr(auth_client, method)(path)
        assert response.status_code == 400, response.get_data(as_text=True)
        assert response.get_json()['error'] == 'Invalid request body'

    @pytest.mark.parametrize('method,path,payload', ENDPOINTS)
    def test_json_array_body_returns_400(self, auth_client, method, path, payload):
        response = getattr(auth_client, method)(path, json=[1, 2])
        assert response.status_code == 400, response.get_data(as_text=True)

    def test_missing_required_keys_return_400(self, auth_client):
        assert auth_client.post('/api/jobs', json={'hourly_rate': 1}).status_code == 400
        assert auth_client.post('/api/income', json={'date': '2026-01-01'}).status_code == 400
        assert auth_client.post('/api/targets', json={'amount': 1}).status_code == 400
        assert auth_client.post('/api/expenses', json={'amount': 1}).status_code == 400

    def test_non_json_content_type_returns_400(self, auth_client):
        response = auth_client.post('/api/jobs', data='name=x', content_type='text/plain')
        assert response.status_code == 400
        assert response.get_json()['error'] == 'Invalid request body'


class TestAmountValidation:
    @pytest.mark.parametrize('bad', ['nan', 'inf', '-inf', -500, 'abc', None])
    def test_invalid_expense_amounts_rejected(self, auth_client, bad):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': bad, 'description': 'x'
        })
        assert response.status_code == 400, response.get_data(as_text=True)

    @pytest.mark.parametrize('bad', [True, False])
    def test_boolean_amounts_rejected(self, auth_client, sample_job, bad):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': bad
        })
        assert response.status_code == 400

    @pytest.mark.parametrize('bad', ['nan', 'inf', '-inf', -500, 'abc'])
    def test_invalid_income_amounts_rejected(self, auth_client, sample_job, bad):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': bad
        })
        assert response.status_code == 400, response.get_data(as_text=True)

    def test_null_income_amount_rejected(self, auth_client, sample_job):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': None
        })
        assert response.status_code == 400

    def test_empty_amount_uses_job_default(self, auth_client, sample_job):
        """The frontend sends amount:'' when the field is left blank."""
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': ''
        })
        assert response.status_code == 201
        assert response.get_json()['amount'] == 1600.0

    def test_omitted_amount_uses_job_default(self, auth_client, sample_job):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09'
        })
        assert response.status_code == 201
        assert response.get_json()['amount'] == 1600.0

    @pytest.mark.parametrize('bad', ['nan', 'inf', -500, 'abc', None])
    def test_invalid_target_amounts_rejected(self, auth_client, bad):
        response = auth_client.post('/api/targets', json={'month': '2026-04', 'amount': bad})
        assert response.status_code == 400, response.get_data(as_text=True)

    def test_expense_put_invalid_amount_rejected(self, auth_client):
        create = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x'
        })
        expense_id = create.get_json()['id']
        response = auth_client.put(f'/api/expenses/{expense_id}', json={'amount': None})
        assert response.status_code == 400

    def test_infinity_does_not_poison_admin_totals(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': 'inf'
        })
        with flask_app.app_context():
            from sqlalchemy import func
            total = db.session.query(func.sum(IncomeRecord.amount)).scalar() or 0
            assert total == 0


class TestIncomeAmountConsistency:
    def _create(self, auth_client, sample_job, amount=None):
        payload = {'job_id': sample_job['id'], 'date': '2026-04-09'}
        if amount is not None:
            payload['amount'] = amount
        response = auth_client.post('/api/income', json=payload)
        assert response.status_code == 201, response.get_data(as_text=True)
        return response.get_json()['id']

    def _put(self, auth_client, sample_job, record_id, **extra):
        payload = {'job_id': sample_job['id'], 'date': '2026-04-09'}
        payload.update(extra)
        return auth_client.put(f'/api/income/{record_id}', json=payload)

    def test_put_zero_means_job_default(self, auth_client, sample_job):
        record_id = self._create(auth_client, sample_job, 100)
        response = self._put(auth_client, sample_job, record_id, amount=0)
        assert response.status_code == 200
        assert response.get_json()['amount'] == 1600.0

    def test_put_empty_string_means_job_default(self, auth_client, sample_job):
        record_id = self._create(auth_client, sample_job, 100)
        response = self._put(auth_client, sample_job, record_id, amount='')
        assert response.status_code == 200
        assert response.get_json()['amount'] == 1600.0

    def test_put_omitted_amount_preserves_existing_value(self, auth_client, sample_job):
        record_id = self._create(auth_client, sample_job, 250)
        response = self._put(auth_client, sample_job, record_id)
        assert response.status_code == 200
        assert response.get_json()['amount'] == 250.0

    def test_put_explicit_amount_still_works(self, auth_client, sample_job):
        record_id = self._create(auth_client, sample_job, 250)
        response = self._put(auth_client, sample_job, record_id, amount=999)
        assert response.status_code == 200
        assert response.get_json()['amount'] == 999.0

    def test_put_null_amount_rejected(self, auth_client, sample_job):
        record_id = self._create(auth_client, sample_job, 250)
        response = self._put(auth_client, sample_job, record_id, amount=None)
        assert response.status_code == 400


class TestDateValidation:
    @pytest.mark.parametrize('bad', ['not-a-date', '2026-13-45', '2026-02-31', '20260101', '', 'x' * 50])
    def test_invalid_expense_dates_rejected(self, auth_client, bad):
        response = auth_client.post('/api/expenses', json={
            'date': bad, 'amount': 10, 'description': 'x'
        })
        assert response.status_code == 400, response.get_data(as_text=True)

    @pytest.mark.parametrize('bad', ['not-a-date', '2026-13-45', '20260101', ''])
    def test_invalid_income_dates_rejected(self, auth_client, sample_job, bad):
        response = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': bad, 'amount': 10
        })
        assert response.status_code == 400, response.get_data(as_text=True)

    @pytest.mark.parametrize('bad', ['not-a-month', '2026-13', '202604', '', '<img src=x>'])
    def test_invalid_target_months_rejected(self, auth_client, bad):
        response = auth_client.post('/api/targets', json={'month': bad, 'amount': 100})
        assert response.status_code == 400, response.get_data(as_text=True)


class TestAdminRoleSafety:
    def test_invalid_role_rejected(self, admin_client):
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            user = User(username='targetrole', password_hash=hashed, role='user')
            db.session.add(user)
            db.session.commit()
            user_id = user.id
        response = admin_client.put(f'/api/admin/users/{user_id}', json={'role': 'superadmin'})
        assert response.status_code == 400
        with flask_app.app_context():
            assert db.session.get(User, user_id).role == 'user'

    def test_admin_cannot_demote_self(self, admin_client):
        admin_id = admin_client.get('/api/auth/me').get_json()['id']
        response = admin_client.put(f'/api/admin/users/{admin_id}', json={'role': 'user'})
        assert response.status_code == 400
        with flask_app.app_context():
            assert db.session.get(User, admin_id).role == 'admin'

    def test_admin_cannot_delete_self(self, admin_client):
        admin_id = admin_client.get('/api/auth/me').get_json()['id']
        response = admin_client.delete(f'/api/admin/users/{admin_id}')
        assert response.status_code == 400
        with flask_app.app_context():
            assert db.session.get(User, admin_id) is not None


class TestAdminBootstrap:
    def test_first_ever_user_becomes_admin(self, app):
        response = app.test_client().post('/api/auth/register', json={
            'username': 'firstever', 'password': 'pass1234'
        })
        assert response.status_code == 201
        with flask_app.app_context():
            user = User.query.filter_by(username='firstever').first()
            assert user.role == 'admin'

    def test_registration_after_all_users_deleted_is_not_admin(self, app):
        with flask_app.app_context():
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            db.session.add(User(username='originaladmin', password_hash=hashed, role='admin'))
            mark_bootstrap_done()
            db.session.commit()
            for user in User.query.all():
                db.session.delete(user)
            db.session.commit()

        response = app.test_client().post('/api/auth/register', json={
            'username': 'mallory', 'password': 'pass1234'
        })
        assert response.status_code == 201
        with flask_app.app_context():
            user = User.query.filter_by(username='mallory').first()
            assert user.role == 'user'

    def test_registration_on_legacy_db_without_marker_is_not_admin(self, app):
        """Upgraded installs have users but no `setting` row: registration must not be admin."""
        with flask_app.app_context():
            from models import Setting
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            db.session.add(User(username='realadmin', password_hash=hashed, role='admin'))
            db.session.commit()
            assert Setting.query.filter_by(key='admin_bootstrap_done').first() is None

        response = app.test_client().post('/api/auth/register', json={
            'username': 'attacker', 'password': 'pass1234'
        })
        assert response.status_code == 201
        with flask_app.app_context():
            user = User.query.filter_by(username='attacker').first()
            assert user.role == 'user'
            admin = User.query.filter_by(username='realadmin').first()
            assert admin.role == 'admin'

    def test_bootstrap_marker_is_created_on_first_registration(self, app):
        with flask_app.app_context():
            from models import Setting
            assert Setting.query.filter_by(key='admin_bootstrap_done').first() is None
        app.test_client().post('/api/auth/register', json={
            'username': 'firstever', 'password': 'pass1234'
        })
        with flask_app.app_context():
            from models import Setting
            assert Setting.query.filter_by(key='admin_bootstrap_done').first() is not None


class TestJobDeletionSafety:
    def test_job_with_income_records_cannot_be_deleted(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': 100
        })
        response = auth_client.delete(f'/api/jobs/{sample_job["id"]}')
        assert response.status_code == 409
        with flask_app.app_context():
            assert IncomeRecord.query.count() == 1

    def test_empty_job_can_be_deleted(self, auth_client, sample_job):
        response = auth_client.delete(f'/api/jobs/{sample_job["id"]}')
        assert response.status_code == 200
        with flask_app.app_context():
            assert IncomeRecord.query.count() == 0


class TestSecurityHeaders:
    def test_security_headers_present(self, client):
        response = client.get('/dashboard-v2')
        assert response.status_code == 200
        assert response.headers['X-Content-Type-Options'] == 'nosniff'
        assert response.headers['X-Frame-Options'] == 'DENY'
        assert response.headers['Referrer-Policy'] == 'same-origin'

    def test_api_responses_are_not_cached(self, auth_client):
        response = auth_client.get('/api/jobs')
        assert response.headers.get('Cache-Control') == 'no-store'

    def test_session_cookie_is_samesite_lax(self, app):
        assert app.config['SESSION_COOKIE_SAMESITE'] == 'Lax'
        assert app.config['SESSION_COOKIE_HTTPONLY'] is True
        assert app.config['REMEMBER_COOKIE'] is False


class TestInputSanitisation:
    def test_job_color_must_be_hex(self, auth_client):
        response = auth_client.post('/api/jobs', json={
            'name': 'Test', 'hourly_rate': 10, 'hours_per_day': 1,
            'color': 'red; background: url(evil)'
        })
        assert response.status_code == 201
        assert response.get_json()['color'] == '#18181b'

    def test_job_name_length_capped(self, auth_client):
        response = auth_client.post('/api/jobs', json={
            'name': 'A' * 300, 'hourly_rate': 10, 'hours_per_day': 1
        })
        assert response.status_code == 400
        assert 'at most 100 characters' in response.get_json()['error']

    def test_expense_description_length_capped(self, auth_client):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'D' * 400
        })
        assert response.status_code == 400
        assert 'at most 200 characters' in response.get_json()['error']

    def test_expense_tags_must_be_list_or_string(self, auth_client):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x', 'tags': {'a': 1}
        })
        assert response.status_code == 201
        assert response.get_json()['tags'] == []

    def test_expense_tags_length_capped(self, auth_client):
        response = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10, 'description': 'x', 'tags': ['t' * 800]
        })
        assert response.status_code == 201
        assert len(response.get_json()['tags'][0]) <= 500


class TestXSSEscaping:
    """Regression tests proving API data cannot inject markup into the SPA (S2)."""

    XSS_PAYLOAD = '<img src=x onerror=alert(1)>'
    ATTR_PAYLOAD = '"><script>alert(1)</script>'
    JS_PAYLOAD = "x');alert(document.cookie);//"

    def _template(self, name='index.html'):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        parts = []
        with open(os.path.join(root, 'templates', name), encoding='utf-8') as fh:
            parts.append(fh.read())
        js_map = {'index.html': 'app.js'}
        if name in js_map:
            js_path = os.path.join(root, 'static', 'js', js_map[name])
            if os.path.exists(js_path):
                with open(js_path, encoding='utf-8') as fh:
                    parts.append(fh.read())
        return '\n'.join(parts)

    @pytest.mark.parametrize('pattern', [
        r'\$\{job\.name\}',
        r'\$\{job\.color\}',
        r'\$\{mainJob\.color\}',
        r'\$\{record\.job_name\}',
        r'\$\{e\.description\}',
        r'\$\{t\.month\}',
        r'\$\{user\.username\}',
        r'\$\{act\.username\}',
        r'\$\{act\.job_name\}',
        r'#\$\{tag\}',
        r'data-color="\$\{job\.color\}"',
    ])
    def test_no_raw_interpolation_of_api_fields(self, pattern):
        template = self._template()
        hits = re.findall(pattern, template)
        assert not hits, f'raw interpolation found: {hits[:3]}'

    def test_escapers_neutralise_html_payloads(self):
        template = self._template()
        assert 'const escHtml' in template
        assert 'const escJs' in template
        for escaper in ('&amp;', '&lt;', '&gt;', '&quot;', '&#39;'):
            assert escaper in template

    def test_escaper_covers_quote_breaks(self):
        template = self._template()
        esc_html = re.search(r'const escHtml = \(s = \'\'\) =>.*?replace\(/\'/g, \'&#39;\'\);', template, re.S)
        assert esc_html is not None, 'escHtml helper not found'
        body = esc_html.group(0)
        assert '&quot;' in body, 'escHtml must escape double quotes'
        assert '&#39;' in body, 'escHtml must escape single quotes'

    def test_command_center_escaper_covers_quotes(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, 'static', 'js', 'dashboard-v2.js'), encoding='utf-8') as fh:
            source = fh.read()
        assert 'function esc(value)' in source
        for escaper in ('&amp;', '&lt;', '&gt;', '&quot;', '&#39;'):
            assert escaper in source

    def test_xss_payloads_are_stored_but_escaped_on_render(self, auth_client):
        job = auth_client.post('/api/jobs', json={
            'name': self.XSS_PAYLOAD, 'hourly_rate': 10, 'hours_per_day': 1
        }).get_json()
        assert job['name'] == self.XSS_PAYLOAD

        expense = auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 10,
            'description': self.XSS_PAYLOAD, 'tags': [self.JS_PAYLOAD]
        }).get_json()
        assert expense['description'] == self.XSS_PAYLOAD

        template = self._template()
        assert f"${{escHtml(job.name)}}" in template or "escHtml(job.name)" in template

    def test_inline_handlers_do_not_use_raw_json_stringify(self):
        template = self._template()
        assert 'JSON.stringify(job).replace' not in template

    def test_inline_handler_arguments_use_handler_escaper(self):
        template = self._template()
        # Values interpolated into onclick="fn(...)" must use the attribute-aware escaper.
        handler_calls = re.findall(r'onclick="[^"]*\$\{esc(Js|HandlerArg)\(([^)]*)\)\}', template)
        assert handler_calls, 'no inline handler interpolation found to check'
        for escaper, _ in handler_calls:
            assert escaper == 'HandlerArg', (
                'inline handler argument uses escJs, which emits raw double quotes and '
                'breaks out of the HTML attribute'
            )
    def test_handler_escaper_encodes_html_then_js_once(self):
        template = self._template()
        body = re.search(r'const escHandlerArg = .*?;', template, re.S)
        assert body is not None, 'escHandlerArg helper not found'
        source = body.group(0)
        # escAttr (HTML entity encoding) must be applied to the escJs (JS) output,
        # exactly once. Applying it twice double-encodes and breaks the value.
        assert 'escAttr(escJs(' in source
        assert source.count('escAttr(') == 1

    def test_handler_escaper_round_trips_payloads(self):
        template = self._template()
        assert 'const escHandlerArg' in template
        # The helper must entity-encode the double quote produced by JSON encoding.
        assert "escAttr" in template
        assert ".replace(/\"/g, '&quot;')" in template



class TestUsernameMigration:
    """The backfill must use the same NFKC+casefold rule the app uses at runtime."""

    def _insert_legacy_user(self, username, normalized, role='user', user_id=None):
        from sqlalchemy import text
        params = {
            'u': username,
            'n': normalized,
            'h': bcrypt.generate_password_hash('pass1234').decode('utf-8'),
            'r': role,
        }
        if user_id is None:
            db.session.execute(text(
                "INSERT INTO user (username, username_normalized, password_hash, role) "
                "VALUES (:u, :n, :h, :r)"
            ), params)
        else:
            params['i'] = user_id
            db.session.execute(text(
                "INSERT INTO user (id, username, username_normalized, password_hash, role) "
                "VALUES (:i, :u, :n, :h, :r)"
            ), params)
        db.session.commit()

    def _drop_unique_index(self):
        """Legacy installs gain the column via ALTER TABLE, so it has no unique index yet."""
        from sqlalchemy import text
        db.session.execute(text("DROP INDEX IF EXISTS ix_user_username_normalized"))
        db.session.commit()

    def test_backfill_repairs_non_ascii_usernames(self, app):
        from sqlalchemy import text
        from app import _backfill_normalized_usernames
        with app.app_context():
            # Simulate what SQL lower() leaves behind on SQLite / PostgreSQL.
            self._insert_legacy_user('ÄÖÜ', 'ÄÖÜ')
            self._insert_legacy_user('ﬁnance', 'ﬁnance')
            _backfill_normalized_usernames()
            rows = dict(db.session.execute(
                text("SELECT username, username_normalized FROM user")
            ).fetchall())
            assert rows['ÄÖÜ'] == 'äöü'
            assert rows['ﬁnance'] == 'finance'

    def test_legacy_non_ascii_account_can_log_in_after_backfill(self, app):
        from app import _backfill_normalized_usernames
        with app.app_context():
            self._insert_legacy_user('ÄÖÜ', 'ÄÖÜ', role='admin')
            _backfill_normalized_usernames()
        client = app.test_client()
        response = client.post('/api/auth/login', json={'username': 'äöü', 'password': 'pass1234'})
        assert response.status_code == 200, response.get_data(as_text=True)

    def test_duplicate_accounts_are_renamed_and_keep_their_data(self, app):
        from sqlalchemy import text
        from app import _drop_duplicate_normalized_users
        with app.app_context():
            self._drop_unique_index()
            self._insert_legacy_user('Alice', 'alice', role='admin', user_id=1)
            self._insert_legacy_user('alice', 'alice', role='user', user_id=2)
            job = Job(user_id=2, name='Legacy Job', hourly_rate=10, hours_per_day=1)
            db.session.add(job)
            db.session.commit()
            job_id = job.id

            _drop_duplicate_normalized_users()

            users = db.session.execute(text(
                "SELECT id, username, role FROM user ORDER BY id"
            )).fetchall()
            assert len(users) == 2, 'duplicate account must be renamed, not deleted'
            assert users[0].username == 'Alice' and users[0].role == 'admin'
            assert users[1].username.startswith('alice-dup')
            owner = db.session.execute(
                text("SELECT user_id FROM job WHERE id = :i"), {'i': job_id}
            ).fetchone()
            assert owner.user_id == 2

    def test_duplicate_rename_stays_within_username_length(self, app):
        from sqlalchemy import text
        from app import _drop_duplicate_normalized_users, MAX_USERNAME_LEN
        with app.app_context():
            self._drop_unique_index()
            upper = 'A' * 79 + 'B'
            lower = 'a' * 79 + 'b'
            assert len(upper) == MAX_USERNAME_LEN
            self._insert_legacy_user(upper, upper, user_id=1)
            self._insert_legacy_user(lower, lower, user_id=2)
            _drop_duplicate_normalized_users()
            names = [row.username for row in db.session.execute(text("SELECT username FROM user")).fetchall()]
            assert len(set(names)) == 2
            assert all(len(name) <= MAX_USERNAME_LEN for name in names)

    def test_duplicate_rename_keeps_admin_account(self, app):
        from sqlalchemy import text
        from app import _drop_duplicate_normalized_users
        with app.app_context():
            self._drop_unique_index()
            # The admin is the higher id: it must survive with its original name.
            self._insert_legacy_user('bob', 'bob', role='user', user_id=1)
            self._insert_legacy_user('BOB', 'bob', role='admin', user_id=2)
            _drop_duplicate_normalized_users()
            admin = db.session.execute(
                text("SELECT username, role FROM user WHERE id = 2")
            ).fetchone()
            assert admin.role == 'admin'
            assert admin.username == 'BOB'
            assert User.query.filter(User.role == 'admin').count() == 1


class TestBootstrapSeed:
    def test_seed_flag_is_not_created_on_empty_database(self, app):
        from app import _seed_bootstrap_flag
        from models import Setting
        with app.app_context():
            assert User.query.count() == 0
            _seed_bootstrap_flag()
            assert Setting.query.filter_by(key='admin_bootstrap_done').first() is None

    def test_first_registration_on_seeded_empty_database_is_admin(self, app):
        from app import _seed_bootstrap_flag
        with app.app_context():
            _seed_bootstrap_flag()
        response = app.test_client().post('/api/auth/register', json={
            'username': 'owner', 'password': 'pass1234'
        })
        assert response.status_code == 201
        with app.app_context():
            assert User.query.filter_by(username='owner').first().role == 'admin'

    def test_seed_flag_is_created_when_users_already_exist(self, app):
        from app import _seed_bootstrap_flag
        from models import Setting
        with app.app_context():
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            db.session.add(User(username='existing', password_hash=hashed, role='user'))
            db.session.commit()
            _seed_bootstrap_flag()
            assert Setting.query.filter_by(key='admin_bootstrap_done').first() is not None


class TestUsernameNormalization:
    def test_expanding_codepoints_do_not_overflow_the_column(self, app):
        name = 'ﬁ' * 80
        response = app.test_client().post('/api/auth/register', json={
            'username': name, 'password': 'pass1234'
        })
        assert response.status_code == 201, response.get_data(as_text=True)
        client = app.test_client()
        login = client.post('/api/auth/login', json={'username': name, 'password': 'pass1234'})
        assert login.status_code == 200, login.get_data(as_text=True)
        with app.app_context():
            user = User.query.filter_by(username=name).first()
            assert user is not None
            assert len(user.username_normalized) <= 80

    def test_backfill_repairs_collisions_while_unique_index_exists(self, app):
        from app import _backfill_normalized_usernames

        def insert(username, normalized, user_id):
            from sqlalchemy import text
            db.session.execute(text(
                "INSERT INTO user (id, username, username_normalized, password_hash, role) "
                "VALUES (:i, :u, :n, :h, 'user')"
            ), {
                'i': user_id, 'u': username, 'n': normalized,
                'h': bcrypt.generate_password_hash('pass1234').decode('utf-8'),
            })
            db.session.commit()

        with app.app_context():
            # SQL lower() left these untouched on SQLite; casefold collapses them.
            insert('Å', 'Å', 1)
            insert('å', 'å', 2)
            _backfill_normalized_usernames()
            users = User.query.order_by(User.id).all()
            assert len(users) == 2, 'no account may be deleted'
            assert len({u.username_normalized for u in users}) == 2
            assert users[1].username.startswith('å-dup')


class TestCSRFProtection:
    def test_csrf_token_endpoint_returns_token(self, client):
        response = client.get('/api/auth/csrf-token')
        assert response.status_code == 200
        token = response.get_json().get('csrf_token')
        assert isinstance(token, str) and len(token) >= 32

    def test_templates_include_csrf_meta_tag(self, auth_client):
        classic_res = auth_client.get('/classic')
        assert classic_res.status_code == 200
        assert b'<meta name="csrf-token"' in classic_res.data
        command_res = auth_client.get('/dashboard-v2')
        assert command_res.status_code == 200
        assert b'<meta name="csrf-token"' in command_res.data

    def test_mutating_api_rejected_without_csrf_when_enabled(self, app, auth_client):
        app.config['WTF_CSRF_ENABLED'] = True
        try:
            res = auth_client.post('/api/jobs', json={'name': 'NoCSRF', 'hourly_rate': 10, 'hours_per_day': 8})
            assert res.status_code == 403
            assert 'CSRF' in res.get_json()['error']
        finally:
            app.config['WTF_CSRF_ENABLED'] = False

    def test_mutating_api_rejected_with_wrong_csrf_token(self, app, auth_client):
        app.config['WTF_CSRF_ENABLED'] = True
        try:
            auth_client.get('/api/auth/csrf-token')
            res = auth_client.post(
                '/api/jobs',
                json={'name': 'WrongCSRF', 'hourly_rate': 10, 'hours_per_day': 8},
                headers={'X-CSRF-Token': 'wrong-token'},
            )
            assert res.status_code == 403
        finally:
            app.config['WTF_CSRF_ENABLED'] = False

    def test_csrf_token_rotates_on_logout(self, auth_client):
        token_before = auth_client.get('/api/auth/csrf-token').get_json()['csrf_token']
        assert auth_client.post('/api/auth/logout').status_code == 200
        token_after = auth_client.get('/api/auth/csrf-token').get_json()['csrf_token']
        assert token_after != token_before

    def test_mutating_api_succeeds_with_valid_csrf_header(self, app, auth_client):
        app.config['WTF_CSRF_ENABLED'] = True
        try:
            token = auth_client.get('/api/auth/csrf-token').get_json()['csrf_token']
            res = auth_client.post(
                '/api/jobs',
                json={'name': 'WithCSRF', 'hourly_rate': 15, 'hours_per_day': 8},
                headers={'X-CSRF-Token': token},
            )
            assert res.status_code == 201
            assert res.get_json()['name'] == 'WithCSRF'
        finally:
            app.config['WTF_CSRF_ENABLED'] = False


class TestRateLimiting:
    def test_login_rate_limit_enforced_when_enabled(self, app, client):
        from app import rate_limiter

        rate_limiter.reset()
        app.config['RATELIMIT_ENABLED'] = True
        try:
            for _ in range(10):
                res = client.post('/api/auth/login', json={'username': 'nobody', 'password': 'wrong'})
                assert res.status_code == 401
                assert 'X-RateLimit-Limit' in res.headers
                assert 'X-RateLimit-Remaining' in res.headers

            blocked = client.post('/api/auth/login', json={'username': 'nobody', 'password': 'wrong'})
            assert blocked.status_code == 429
            assert 'Retry-After' in blocked.headers
            assert blocked.headers['X-RateLimit-Remaining'] == '0'
            assert 'Too many requests' in blocked.get_json()['error']
        finally:
            app.config.pop('RATELIMIT_ENABLED', None)
            rate_limiter.reset()

    def test_rate_limit_isolated_per_ip(self, app, client):
        from app import rate_limiter

        rate_limiter.reset()
        app.config['RATELIMIT_ENABLED'] = True
        try:
            for _ in range(5):
                client.post(
                    '/api/auth/register',
                    json={'username': '', 'password': ''},
                    environ_base={'REMOTE_ADDR': '10.0.0.1'},
                )
            blocked = client.post(
                '/api/auth/register',
                json={'username': '', 'password': ''},
                environ_base={'REMOTE_ADDR': '10.0.0.1'},
            )
            assert blocked.status_code == 429

            other_ip = client.post(
                '/api/auth/register',
                json={'username': '', 'password': ''},
                environ_base={'REMOTE_ADDR': '10.0.0.2'},
            )
            assert other_ip.status_code == 400
        finally:
            app.config.pop('RATELIMIT_ENABLED', None)
            rate_limiter.reset()


class TestUserProfileAndPasswordChange:
    def test_get_profile_requires_auth(self, client):
        assert client.get('/api/auth/profile').status_code == 401

    def test_get_profile_returns_user_and_stats(self, auth_client, sample_job):
        auth_client.post('/api/income', json={'job_id': sample_job['id'], 'date': '2026-04-09', 'amount': 500})
        auth_client.post('/api/expenses', json={'date': '2026-04-09', 'amount': 50, 'description': 'Coffee'})
        auth_client.post('/api/notes', json={'title': 'Hello', 'content': 'World'})

        res = auth_client.get('/api/auth/profile')
        assert res.status_code == 200
        body = res.get_json()
        assert body['username'] == 'testuser'
        assert body['role'] == 'user'
        assert body['stats'] == {
            'jobs_count': 1,
            'income_records_count': 1,
            'expenses_count': 1,
            'notes_count': 1,
        }

    def test_update_profile_username(self, auth_client):
        res = auth_client.put('/api/auth/profile', json={'username': 'renamed_user'})
        assert res.status_code == 200
        assert res.get_json()['username'] == 'renamed_user'

        me = auth_client.get('/api/auth/me').get_json()
        assert me['username'] == 'renamed_user'

    def test_update_profile_rejects_duplicate_case_insensitive_username(self, app, auth_client):
        with app.app_context():
            hashed = bcrypt.generate_password_hash('secret12').decode('utf-8')
            db.session.add(User(username='TakenUser', password_hash=hashed, role='user'))
            db.session.commit()

        res = auth_client.put('/api/auth/profile', json={'username': 'takenuser'})
        assert res.status_code == 400
        assert 'already exists' in res.get_json()['error']

    def test_update_profile_rejects_empty_and_overlong_username(self, auth_client):
        assert auth_client.put('/api/auth/profile', json={'username': '   '}).status_code == 400
        assert auth_client.put('/api/auth/profile', json={'username': 'a' * 81}).status_code == 400
        assert auth_client.put('/api/auth/profile', json={'username': 123}).status_code == 400

    def test_change_password_success_and_login_with_new_password(self, app, auth_client):
        res = auth_client.post('/api/auth/change-password', json={
            'current_password': 'testpass',
            'new_password': 'newstrongpass'
        })
        assert res.status_code == 200
        assert 'Password updated' in res.get_json()['message']

        auth_client.post('/api/auth/logout')
        old_login = auth_client.post('/api/auth/login', json={'username': 'testuser', 'password': 'testpass'})
        assert old_login.status_code == 401
        new_login = auth_client.post('/api/auth/login', json={'username': 'testuser', 'password': 'newstrongpass'})
        assert new_login.status_code == 200

    def test_change_password_invalidates_unused_reset_tokens(self, app, auth_client):
        token = issue_reset_token(app, username='testuser')
        auth_client.post('/api/auth/login', json={'username': 'testuser', 'password': 'testpass'})
        res = auth_client.post('/api/auth/change-password', json={
            'current_password': 'testpass',
            'new_password': 'newstrongpass'
        })
        assert res.status_code == 200

        reset_res = auth_client.post('/api/auth/reset-password', json={
            'username': 'testuser',
            'token': token,
            'new_password': 'anotherpass'
        })
        assert reset_res.status_code == 400

    def test_change_password_rejects_wrong_current_or_invalid_new(self, auth_client):
        wrong = auth_client.post('/api/auth/change-password', json={
            'current_password': 'wrongpass',
            'new_password': 'newstrongpass'
        })
        assert wrong.status_code == 400
        assert 'incorrect' in wrong.get_json()['error'].lower()

        short = auth_client.post('/api/auth/change-password', json={
            'current_password': 'testpass',
            'new_password': '123'
        })
        assert short.status_code == 400

        too_long = auth_client.post('/api/auth/change-password', json={
            'current_password': 'testpass',
            'new_password': 'x' * 73
        })
        assert too_long.status_code == 400


class TestStaticAssets:
    @pytest.mark.parametrize('path', [
        '/static/css/app.css',
        '/static/js/app.js',
        '/static/js/csrf.js',
        '/static/css/dashboard-v2.css',
        '/static/js/dashboard-v2.js',
    ])
    def test_static_assets_served(self, client, path):
        res = client.get(path)
        assert res.status_code == 200
        assert len(res.data) > 0

    def test_classic_removes_duplicate_tailwind_v4(self, client):
        html = client.get('/classic').get_data(as_text=True)
        assert 'cdn.tailwindcss.com' in html
        assert '@tailwindcss/browser@4' not in html
        assert 'aria-live="polite"' in html

    def test_app_css_font_and_dark_focus(self, client):
        css = client.get('/static/css/app.css').get_data(as_text=True)
        assert "'Plus Jakarta Sans'" in css
        assert "'Plus+Jakarta+Sans'" not in css
        assert 'html.dark .focus\\:bg-white:focus' in css

    def test_app_js_routing_and_no_duplicate_notes(self, client):
        js = client.get('/static/js/app.js').get_data(as_text=True)
        assert 'function renderNotes(' not in js
        assert 'window.history.pushState' in js
        assert "window.addEventListener('popstate'" in js
        assert 'window.deleteTarget' in js
        assert 'window.generateResetCode' in js
        assert 'createChart(' in js

    def test_notes_consolidated_into_command_center(self, client):
        response = client.get('/notes')
        assert response.status_code == 302
        assert response.headers['Location'].endswith('/dashboard-v2?view=notes')
        js = client.get('/static/js/dashboard-v2.js').get_data(as_text=True)
        assert 'renderNotesView' in js
        assert '/api/notes' in js

    def test_legacy_removed_notes_assets_are_gone(self, client):
        assert client.get('/static/css/notes.css').status_code == 404
        assert client.get('/static/js/notes.js').status_code == 404
        assert client.get('/note.html').status_code == 404


class TestResetTokenPruning:
    def test_expired_tokens_pruned_on_forgot_password(self, admin_client):
        from datetime import timedelta
        from models import PasswordResetToken
        from validators import utcnow

        with flask_app.app_context():
            user = User.query.filter_by(role='admin').first()
            admin_username = user.username
            expired = PasswordResetToken(
                user_id=user.id,
                token='expired-token-hash-001',
                expires_at=utcnow() - timedelta(minutes=5),
                used=False,
            )
            valid = PasswordResetToken(
                user_id=user.id,
                token='valid-token-hash-001',
                expires_at=utcnow() + timedelta(minutes=25),
                used=False,
            )
            db.session.add_all([expired, valid])
            db.session.commit()

        res = admin_client.post('/api/auth/forgot-password', json={'username': admin_username})
        assert res.status_code == 200
        assert 'reset_token' in res.get_json()

        with flask_app.app_context():
            assert PasswordResetToken.query.filter_by(token='expired-token-hash-001').first() is None
            remaining = PasswordResetToken.query.filter_by(token='valid-token-hash-001').first()
            assert remaining is not None
            assert remaining.used is True


class TestTargetDeletion:
    def test_delete_own_target(self, auth_client):
        create = auth_client.post('/api/targets', json={'month': '2026-06', 'amount': 50000})
        assert create.status_code == 200
        target_id = create.get_json()['id']

        res = auth_client.delete(f'/api/targets/{target_id}')
        assert res.status_code == 200
        assert res.get_json()['message'] == 'Target deleted'

        listing = auth_client.get('/api/targets').get_json()
        assert all(t['id'] != target_id for t in listing)

    def test_delete_missing_target_returns_404(self, auth_client):
        res = auth_client.delete('/api/targets/999999')
        assert res.status_code == 404

    def test_delete_other_users_target_returns_404(self, auth_client, client):
        create = auth_client.post('/api/targets', json={'month': '2026-07', 'amount': 40000})
        target_id = create.get_json()['id']

        auth_client.post('/api/auth/logout')
        client.post('/api/auth/register', json={'username': 'otheruser', 'password': 'password123'})
        client.post('/api/auth/login', json={'username': 'otheruser', 'password': 'password123'})

        res = client.delete(f'/api/targets/{target_id}')
        assert res.status_code == 404

    def test_delete_target_unauthenticated_returns_401(self, client):
        res = client.delete('/api/targets/1')
        assert res.status_code == 401


class TestFilteringAndPagination:
    def test_income_month_filter_and_pagination(self, auth_client, sample_job):
        for date, amt in [
            ('2026-04-01', 1000),
            ('2026-04-02', 2000),
            ('2026-04-03', 3000),
            ('2026-05-01', 4000),
        ]:
            r = auth_client.post('/api/income', json={'job_id': sample_job['id'], 'date': date, 'amount': amt})
            assert r.status_code == 201

        full = auth_client.get('/api/income')
        assert full.status_code == 200
        assert len(full.get_json()) == 4
        assert 'X-Total-Count' not in full.headers

        filtered = auth_client.get('/api/income?month=2026-04')
        assert filtered.status_code == 200
        assert len(filtered.get_json()) == 3

        paged = auth_client.get('/api/income?month=2026-04&limit=2&offset=1')
        assert paged.status_code == 200
        assert len(paged.get_json()) == 2
        assert paged.headers.get('X-Total-Count') == '3'

        assert auth_client.get('/api/income?month=bad').status_code == 400
        assert auth_client.get('/api/income?limit=0').status_code == 400
        assert auth_client.get('/api/income?offset=-1').status_code == 400
        assert auth_client.get('/api/income?offset=999999999999999999999999').status_code == 400

    def test_expenses_month_filter_and_pagination(self, auth_client):
        for date, desc in [
            ('2026-04-01', 'A'),
            ('2026-04-02', 'B'),
            ('2026-05-01', 'C'),
        ]:
            r = auth_client.post('/api/expenses', json={'date': date, 'amount': 100, 'description': desc})
            assert r.status_code == 201

        paged = auth_client.get('/api/expenses?month=2026-04&limit=1&offset=0')
        assert paged.status_code == 200
        assert len(paged.get_json()) == 1
        assert paged.headers.get('X-Total-Count') == '2'
        assert auth_client.get('/api/expenses?month=2026-13').status_code == 400
        assert auth_client.get('/api/expenses?limit=abc').status_code == 400

    def test_notes_month_filter_and_pagination(self, auth_client):
        from datetime import datetime

        for title in ['N1', 'N2', 'N3']:
            r = auth_client.post('/api/notes', json={'title': title, 'content': 'body'})
            assert r.status_code == 201

        with flask_app.app_context():
            notes = Note.query.order_by(Note.id.asc()).all()
            notes[0].updated_at = datetime(2026, 3, 15, 10, 0, 0)
            notes[1].updated_at = datetime(2026, 4, 10, 10, 0, 0)
            notes[2].updated_at = datetime(2026, 4, 20, 10, 0, 0)
            db.session.commit()

        paged = auth_client.get('/api/notes?month=2026-04&limit=1&offset=1')
        assert paged.status_code == 200
        assert len(paged.get_json()) == 1
        assert paged.headers.get('X-Total-Count') == '2'
        assert auth_client.get('/api/notes?month=invalid').status_code == 400
        assert auth_client.get('/api/notes?limit=9999').status_code == 400


class TestAdminAnalyticsAndMonetaryPrecision:
    def test_admin_stats_daily_trend_and_eager_user(self, admin_client):
        from validators import utcnow

        job_res = admin_client.post('/api/jobs', json={
            'name': 'Admin Job', 'hourly_rate': 200, 'hours_per_day': 8, 'color': '#18181b'
        })
        assert job_res.status_code == 201
        job_id = job_res.get_json()['id']

        today_str = utcnow().date().strftime('%Y-%m-%d')
        r = admin_client.post('/api/income', json={'job_id': job_id, 'date': today_str, 'amount': 123.45})
        assert r.status_code == 201

        res = admin_client.get('/api/admin/stats')
        assert res.status_code == 200
        data = res.get_json()
        assert 'daily_trend' in data
        assert len(data['daily_trend']) == 30
        assert data['daily_trend'][-1]['date'] == today_str
        assert data['daily_trend'][-1]['total'] == pytest.approx(123.45)
        assert data['recent_activity'][0]['username'] == 'admin'
        assert data['recent_activity'][0]['amount'] == pytest.approx(123.45)

    def test_monetary_precision_and_overflow_rejected(self, auth_client):
        job_res = auth_client.post('/api/jobs', json={
            'name': 'Precise Job',
            'hourly_rate': 123.45,
            'hours_per_day': 8,
            'color': '#10b981',
        })
        assert job_res.status_code == 201
        assert job_res.get_json()['hourly_rate'] == pytest.approx(123.45)

        overflow_res = auth_client.post('/api/expenses', json={
            'date': '2026-04-09',
            'amount': 999999999999.99,
            'description': 'too big',
        })
        assert overflow_res.status_code == 400


class TestDashboardV2:
    def _seed_april(self, auth_client):
        job_a = auth_client.post('/api/jobs', json={
            'name': 'Design', 'hourly_rate': 200, 'hours_per_day': 8, 'color': '#1a7458'
        }).get_json()
        job_b = auth_client.post('/api/jobs', json={
            'name': 'Tutoring', 'hourly_rate': 100, 'hours_per_day': 4, 'color': '#7768c2'
        }).get_json()
        for job_id, date, amount in [
            (job_a['id'], '2026-03-10', 1000),
            (job_a['id'], '2026-04-02', 2000),
            (job_b['id'], '2026-04-05', 1000),
        ]:
            assert auth_client.post('/api/income', json={
                'job_id': job_id, 'date': date, 'amount': amount
            }).status_code == 201
        assert auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 400, 'description': 'Lunch',
            'tags': ['food'], 'expense_type': 'daily'
        }).status_code == 201
        assert auth_client.post('/api/expenses', json={
            'date': '2026-04-10', 'amount': 500, 'description': 'Rent',
            'tags': ['rent'], 'expense_type': 'bills'
        }).status_code == 201
        assert auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        }).status_code == 200
        assert auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'bills', 'limit_amount': 400
        }).status_code == 200
        assert auth_client.post('/api/targets', json={
            'month': '2026-04', 'amount': 4000, 'work_days_per_week': 5
        }).status_code == 200
        assert auth_client.post('/api/notes', json={
            'title': 'Pinned plan', 'content': 'Keep going', 'pinned': True
        }).status_code == 201
        assert auth_client.post('/api/notes', json={
            'title': 'Unpinned', 'content': 'Later', 'pinned': False
        }).status_code == 201
        return job_a, job_b

    def test_summary_requires_auth(self, client):
        response = client.get('/api/dashboard/summary')
        assert response.status_code == 401

    def test_summary_validates_query(self, auth_client):
        assert auth_client.get('/api/dashboard/summary?month=2026-13').status_code == 400
        assert auth_client.get('/api/dashboard/summary?month=bad').status_code == 400
        assert auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-31').status_code == 400
        assert auth_client.get('/api/dashboard/summary?month=2026-04&today=bad').status_code == 400

    def test_summary_kpis_target_trend_budgets_and_activity(self, auth_client):
        job_a, job_b = self._seed_april(auth_client)
        response = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15')
        assert response.status_code == 200
        data = response.get_json()

        assert data['month'] == '2026-04'
        assert data['previous_month'] == '2026-03'
        kpis = data['kpis']
        assert kpis['income'] == {
            'total': 3000.0,
            'count': 2,
            'previous': 1000.0,
            'change_amount': 2000.0,
            'delta_percent': 200.0,
        }
        assert kpis['expenses']['total'] == 900.0
        assert kpis['expenses']['count'] == 2
        assert kpis['expenses']['previous'] == 0.0
        assert kpis['expenses']['delta_percent'] is None
        assert kpis['expenses']['budget_limit'] == 1400.0
        assert kpis['expenses']['budgeted_spend'] == 900.0
        assert kpis['expenses']['budget_used_percent'] == pytest.approx(64.3)
        assert kpis['net']['total'] == 2100.0
        assert kpis['net']['previous'] == 1000.0
        assert kpis['net']['delta_percent'] == 110.0
        assert kpis['net']['savings_rate'] == 70.0

        target = data['target']
        assert target['set'] is True
        assert target['amount'] == 4000.0
        assert target['earned'] == 3000.0
        assert target['remaining'] == 1000.0
        assert target['percent'] == 75.0
        assert target['expected_percent'] == 50.0
        assert target['status'] == 'ahead'
        assert target['days_in_month'] == 30
        assert target['days_elapsed'] == 15
        assert target['days_remaining'] == 15
        assert target['projected'] == 6000.0
        assert target['pacing_unit'] == 'workday'
        assert target['work_days_remaining'] == 12.0
        assert target['daily_needed'] == pytest.approx(83.33)
        assert target['is_achieved'] is False

        trend = data['cashflow']
        assert [item['month'] for item in trend] == [
            '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04'
        ]
        assert trend[0] == {'month': '2025-11', 'income': 0.0, 'expenses': 0.0, 'net': 0.0}
        assert trend[-2] == {'month': '2026-03', 'income': 1000.0, 'expenses': 0.0, 'net': 1000.0}
        assert trend[-1] == {'month': '2026-04', 'income': 3000.0, 'expenses': 900.0, 'net': 2100.0}

        expenses = data['expenses']
        assert expenses['total'] == 900.0
        assert expenses['by_type'] == {'daily': 400.0, 'bills': 500.0}
        assert expenses['by_tag'] == {'food': 400.0, 'rent': 500.0}
        assert expenses['budgets']['daily']['status'] == 'ok'
        assert expenses['budgets']['daily']['percent'] == 40.0
        assert expenses['budgets']['bills']['status'] == 'over'
        assert expenses['budgets']['bills']['remaining'] == -100.0
        assert expenses['budgets']['work']['status'] == 'unset'

        jobs = data['jobs']
        assert [job['name'] for job in jobs] == ['Design', 'Tutoring']
        assert jobs[0]['id'] == job_a['id']
        assert jobs[0]['month_income'] == 2000.0
        assert jobs[0]['month_entries'] == 1
        assert jobs[0]['share_percent'] == 66.7
        assert jobs[0]['estimated_daily'] == 1600.0
        assert jobs[0]['color'] == '#1a7458'
        assert jobs[1]['id'] == job_b['id']
        assert jobs[1]['share_percent'] == 33.3

        recent = data['recent_transactions']
        assert [item['kind'] for item in recent] == ['expense', 'expense', 'income', 'income', 'income']
        assert recent[0]['title'] == 'Rent'
        assert recent[0]['amount'] == 500.0
        assert recent[0]['expense_type'] == 'bills'
        assert recent[0]['tags'] == ['rent']
        income_item = recent[2]
        assert income_item['job_id'] == job_b['id']
        assert income_item['job_name'] == 'Tutoring'
        assert income_item['job_color'] == '#7768c2'
        assert income_item['title'] == 'Tutoring'

        assert data['notes']['total'] == 2
        assert [note['title'] for note in data['notes']['pinned']] == ['Pinned plan']

    def test_summary_closed_month_achieved_and_behind(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-03-05', 'amount': 2500
        })
        auth_client.post('/api/targets', json={'month': '2026-03', 'amount': 2000})
        data = auth_client.get('/api/dashboard/summary?month=2026-03&today=2026-04-15').get_json()
        target = data['target']
        assert target['status'] == 'achieved'
        assert target['is_achieved'] is True
        assert target['percent'] == 125.0
        assert target['remaining'] == 0.0
        assert target['projected'] == 2500.0
        assert target['daily_needed'] == 0.0
        assert target['days_elapsed'] == 31
        assert target['days_remaining'] == 0

        auth_client.post('/api/targets', json={'month': '2026-02', 'amount': 5000})
        missed = auth_client.get('/api/dashboard/summary?month=2026-02&today=2026-04-15').get_json()['target']
        assert missed['status'] == 'behind'
        assert missed['is_achieved'] is False
        assert missed['remaining'] == 5000.0
        assert missed['projected'] == 0.0
        assert missed['days_remaining'] == 0

    def test_summary_scheduled_month_and_no_target(self, auth_client):
        auth_client.post('/api/targets', json={'month': '2026-05', 'amount': 3100})
        data = auth_client.get('/api/dashboard/summary?month=2026-05&today=2026-04-15').get_json()
        target = data['target']
        assert target['status'] == 'scheduled'
        assert target['days_elapsed'] == 0
        assert target['days_remaining'] == 31
        assert target['expected_percent'] == 0.0
        assert target['projected'] == 0.0
        assert target['daily_needed'] == 100.0
        assert target['pacing_unit'] == 'day'

        no_target = auth_client.get('/api/dashboard/summary?month=2026-06&today=2026-04-15').get_json()['target']
        assert no_target['set'] is False
        assert no_target['status'] == 'no_target'
        assert no_target['amount'] is None
        assert no_target['remaining'] is None
        assert no_target['percent'] is None
        assert no_target['projected'] is None

    def test_summary_future_month_already_funded_is_achieved(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-05-02', 'amount': 5000
        })
        auth_client.post('/api/targets', json={'month': '2026-05', 'amount': 4000})
        target = auth_client.get('/api/dashboard/summary?month=2026-05&today=2026-04-15').get_json()['target']
        assert target['status'] == 'achieved'
        assert target['is_achieved'] is True
        assert target['projected'] == 5000.0
        assert target['daily_needed'] == 0.0
        assert target['days_elapsed'] == 0

    def test_summary_zero_amount_target_is_treated_as_achieved(self, auth_client):
        auth_client.post('/api/targets', json={'month': '2026-04', 'amount': 0})
        target = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15').get_json()['target']
        assert target['set'] is True
        assert target['amount'] == 0.0
        assert target['percent'] == 100.0
        assert target['remaining'] == 0.0
        assert target['status'] == 'achieved'
        assert target['is_achieved'] is True
        assert target['daily_needed'] == 0.0

    def test_summary_budget_usage_excludes_unbudgeted_categories(self, auth_client):
        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 400, 'description': 'Lunch', 'expense_type': 'daily'
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-10', 'amount': 2000, 'description': 'Rent', 'expense_type': 'bills'
        })
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 1000
        })
        data = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15').get_json()
        expenses = data['kpis']['expenses']
        assert expenses['total'] == 2400.0
        assert expenses['budget_limit'] == 1000.0
        assert expenses['budgeted_spend'] == 400.0
        assert expenses['budget_used_percent'] == 40.0
        assert data['expenses']['budgets']['daily']['percent'] == 40.0
        assert data['expenses']['budgets']['bills']['status'] == 'unset'
        assert data['expenses']['budgets']['bills']['spent'] == 2000.0

    def test_summary_zero_limit_budgets_are_consistent(self, auth_client):
        auth_client.post('/api/expenses/budgets', json={
            'month': '2026-04', 'expense_type': 'daily', 'limit_amount': 0
        })
        before = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15').get_json()
        expenses = before['kpis']['expenses']
        assert expenses['budget_limit'] == 0.0
        assert expenses['budgeted_spend'] == 0.0
        assert expenses['budget_used_percent'] is None
        assert before['expenses']['budgets']['daily']['status'] == 'ok'
        assert before['expenses']['budgets']['daily']['percent'] is None

        auth_client.post('/api/expenses', json={
            'date': '2026-04-09', 'amount': 50, 'description': 'Coffee', 'expense_type': 'daily'
        })
        after = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15').get_json()
        expenses = after['kpis']['expenses']
        assert expenses['budget_limit'] == 0.0
        assert expenses['budgeted_spend'] == 50.0
        assert expenses['budget_used_percent'] is None
        assert after['expenses']['budgets']['daily']['status'] == 'over'
        assert after['expenses']['budgets']['daily']['percent'] is None

    def test_summary_last_day_of_current_month_is_not_closed(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-02', 'amount': 1000
        })
        auth_client.post('/api/targets', json={'month': '2026-04', 'amount': 5000})
        target = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-30').get_json()['target']
        assert target['status'] == 'behind'
        assert target['is_achieved'] is False
        assert target['days_elapsed'] == 30
        assert target['days_remaining'] == 0
        assert target['expected_percent'] == 100.0
        assert target['projected'] == 1000.0
        assert target['daily_needed'] == 4000.0

    def test_summary_year_rollover_cashflow_and_previous_month(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2025-12-15', 'amount': 1000
        })
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-01-10', 'amount': 2000
        })
        auth_client.post('/api/expenses', json={
            'date': '2025-12-20', 'amount': 300, 'description': 'Celebration'
        })
        data = auth_client.get('/api/dashboard/summary?month=2026-01&today=2026-01-31').get_json()
        assert data['previous_month'] == '2025-12'
        assert [item['month'] for item in data['cashflow']] == [
            '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01'
        ]
        assert data['cashflow'][-2] == {'month': '2025-12', 'income': 1000.0, 'expenses': 300.0, 'net': 700.0}
        assert data['cashflow'][-1] == {'month': '2026-01', 'income': 2000.0, 'expenses': 0.0, 'net': 2000.0}
        assert data['kpis']['income']['previous'] == 1000.0
        assert data['kpis']['income']['delta_percent'] == 100.0
        assert data['kpis']['expenses']['previous'] == 300.0
        assert data['kpis']['expenses']['delta_percent'] == -100.0

    def test_summary_custom_months_window_and_validation(self, auth_client, sample_job):
        for date, amount in [('2025-02-10', 100), ('2025-12-15', 1000), ('2026-01-10', 2000)]:
            auth_client.post('/api/income', json={
                'job_id': sample_job['id'], 'date': date, 'amount': amount
            })
        twelve = auth_client.get('/api/dashboard/summary?month=2026-01&today=2026-01-31&months=12').get_json()
        assert twelve['trend_months'] == 12
        assert len(twelve['cashflow']) == 12
        assert twelve['cashflow'][0]['month'] == '2025-02'
        assert twelve['cashflow'][0]['income'] == 100.0
        assert twelve['cashflow'][-1]['month'] == '2026-01'
        assert twelve['cashflow'][-1]['income'] == 2000.0
        assert twelve['kpis']['income']['total'] == 2000.0

        one = auth_client.get('/api/dashboard/summary?month=2026-01&today=2026-01-31&months=1').get_json()
        assert one['trend_months'] == 1
        assert one['cashflow'] == [{'month': '2026-01', 'income': 2000.0, 'expenses': 0.0, 'net': 2000.0}]

        twenty_four = auth_client.get('/api/dashboard/summary?month=2026-01&today=2026-01-31&months=24').get_json()
        assert twenty_four['trend_months'] == 24
        assert len(twenty_four['cashflow']) == 24
        assert twenty_four['cashflow'][0]['month'] == '2024-02'
        for bad in ['0', '25', 'abc', '', '1.5', '-6']:
            response = auth_client.get(f'/api/dashboard/summary?month=2026-01&months={bad}')
            assert response.status_code == 400
            assert response.get_json()['error'] == 'months must be an integer between 1 and 24'

    def test_summary_default_month_and_today_use_utcnow(self, auth_client, monkeypatch):
        from datetime import datetime
        monkeypatch.setattr('routes.dashboard.utcnow', lambda: datetime(2026, 4, 15, 9, 30, 0))
        data = auth_client.get('/api/dashboard/summary').get_json()
        assert data['month'] == '2026-04'
        assert data['today'] == '2026-04-15'
        assert data['previous_month'] == '2026-03'
        assert data['target']['days_elapsed'] == 15
        assert data['target']['days_remaining'] == 15

    def test_summary_recent_activity_merges_and_orders_beyond_eight(self, auth_client, sample_job):
        for day in range(1, 7):
            auth_client.post('/api/income', json={
                'job_id': sample_job['id'], 'date': f'2026-04-{day:02d}', 'amount': 100 + day
            })
        for day in range(1, 7):
            auth_client.post('/api/expenses', json={
                'date': f'2026-04-{day:02d}', 'amount': 10 + day, 'description': f'Expense {day}'
            })
        recent = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15').get_json()['recent_transactions']
        assert len(recent) == 8
        assert [item['kind'] for item in recent] == [
            'expense', 'income', 'expense', 'income', 'expense', 'income', 'expense', 'income'
        ]
        assert [item['date'] for item in recent] == [
            '2026-04-06', '2026-04-06', '2026-04-05', '2026-04-05',
            '2026-04-04', '2026-04-04', '2026-04-03', '2026-04-03',
        ]
        assert recent[0]['title'] == 'Expense 6'
        assert recent[1]['title'] == 'Test Job'

    def test_summary_is_scoped_to_current_user(self, app, auth_client):
        with app.app_context():
            hashed = bcrypt.generate_password_hash('otherpass').decode('utf-8')
            other = User(username='othersummary', password_hash=hashed, role='user')
            db.session.add(other)
            db.session.commit()
            other_job = Job(name='Secret Job', hourly_rate=999, hours_per_day=8, color='#000000', user_id=other.id)
            db.session.add(other_job)
            db.session.commit()
            db.session.add(IncomeRecord(user_id=other.id, job_id=other_job.id, job_name='Secret Job',
                                        date='2026-04-03', amount=99999))
            db.session.add(Expense(user_id=other.id, date='2026-04-04', amount=4444, description='Secret', tags='x'))
            db.session.add(Target(user_id=other.id, month='2026-04', amount=88888))
            db.session.add(Note(user_id=other.id, title='Secret note', content='hidden', pinned=True))
            db.session.commit()

        data = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-15').get_json()
        assert data['kpis']['income']['total'] == 0.0
        assert data['kpis']['expenses']['total'] == 0.0
        assert data['jobs'] == []
        assert data['recent_transactions'] == []
        assert data['notes'] == {'total': 0, 'pinned': []}
        assert data['target']['set'] is False
        assert all(item['income'] == 0.0 for item in data['cashflow'])

    def test_target_work_days_can_be_cleared_and_preserved(self, auth_client):
        created = auth_client.post('/api/targets', json={
            'month': '2026-08', 'amount': 30000, 'work_days_per_week': 5
        }).get_json()
        assert created['work_days_per_week'] == 5.0

        kept = auth_client.post('/api/targets', json={
            'month': '2026-08', 'amount': 32000
        }).get_json()
        assert kept['amount'] == 32000.0
        assert kept['work_days_per_week'] == 5.0

        cleared = auth_client.post('/api/targets', json={
            'month': '2026-08', 'amount': 32000, 'work_days_per_week': None
        }).get_json()
        assert cleared['work_days_per_week'] is None
        listed = auth_client.get('/api/targets').get_json()
        assert listed[0]['work_days_per_week'] is None

    def test_target_invalid_work_days_rejected(self, auth_client):
        assert auth_client.post('/api/targets', json={
            'month': '2026-08', 'amount': 30000, 'work_days_per_week': 8
        }).status_code == 400
        assert auth_client.post('/api/targets', json={
            'month': '2026-08', 'amount': 30000, 'work_days_per_week': 'five'
        }).status_code == 400

    def test_dashboard_v2_page_and_assets(self, client):
        response = client.get('/dashboard-v2')
        assert response.status_code == 200
        html = response.get_data(as_text=True)
        assert 'IncomeTracker' in html
        assert 'dashboard-v2.css' in html
        assert 'dashboard-v2.js' in html
        assert 'name="csrf-token"' in html
        assert 'csrf.js' in html
        assert 'href="/classic"' in html
        assert 'cdn.jsdelivr.net/npm/chart.js' in html
        csp = response.headers.get('Content-Security-Policy', '')
        assert 'cdn.jsdelivr.net' in csp
        assert 'fonts.googleapis.com' in csp

        for path in ['/static/css/dashboard-v2.css', '/static/js/dashboard-v2.js']:
            asset = client.get(path)
            assert asset.status_code == 200
            assert len(asset.data) > 0


class TestAuditFixes:
    def test_csrf_token_rotates_on_login(self, app, client):
        with app.app_context():
            hashed = bcrypt.generate_password_hash('secret123').decode('utf-8')
            db.session.add(User(username='rotator', password_hash=hashed, role='user'))
            db.session.commit()

        token_before = client.get('/api/auth/csrf-token').get_json()['csrf_token']
        res = client.post('/api/auth/login', json={'username': 'rotator', 'password': 'secret123'})
        assert res.status_code == 200
        token_after = client.get('/api/auth/csrf-token').get_json()['csrf_token']
        assert token_after != token_before

    def test_password_change_revokes_other_sessions(self, app):
        from flask import g
        with app.app_context():
            hashed = bcrypt.generate_password_hash('oldpass123').decode('utf-8')
            db.session.add(User(username='sessionuser', password_hash=hashed, role='user'))
            db.session.commit()

        client_a = app.test_client()
        client_b = app.test_client()
        creds = {'username': 'sessionuser', 'password': 'oldpass123'}
        assert client_a.post('/api/auth/login', json=creds).status_code == 200
        g.pop('_login_user', None)
        assert client_b.post('/api/auth/login', json=creds).status_code == 200
        g.pop('_login_user', None)

        res = client_a.post('/api/auth/change-password', json={
            'current_password': 'oldpass123',
            'new_password': 'newpass456',
        })
        assert res.status_code == 200
        g.pop('_login_user', None)
        assert client_a.get('/api/jobs').status_code == 200
        g.pop('_login_user', None)
        assert client_b.get('/api/jobs').status_code == 401

    def test_password_reset_revokes_existing_session(self, app):
        from flask import g
        with app.app_context():
            hashed = bcrypt.generate_password_hash('oldpass123').decode('utf-8')
            db.session.add(User(username='resetuser', password_hash=hashed, role='user'))
            db.session.commit()

        user_client = app.test_client()
        creds = {'username': 'resetuser', 'password': 'oldpass123'}
        assert user_client.post('/api/auth/login', json=creds).status_code == 200
        g.pop('_login_user', None)
        assert user_client.get('/api/jobs').status_code == 200
        g.pop('_login_user', None)

        token = issue_reset_token(app, 'resetuser')
        g.pop('_login_user', None)
        reset_res = app.test_client().post('/api/auth/reset-password', json={
            'username': 'resetuser',
            'token': token,
            'new_password': 'newpass789',
        })
        assert reset_res.status_code == 200
        g.pop('_login_user', None)
        assert user_client.get('/api/jobs').status_code == 401

    def test_legacy_session_cookie_revoked_on_version_bump(self, app):
        from app import load_user
        with app.app_context():
            hashed = bcrypt.generate_password_hash('legacypass').decode('utf-8')
            user = User(username='legacycookie', password_hash=hashed, role='user')
            db.session.add(user)
            db.session.commit()
            uid = str(user.id)
            assert load_user(uid) is not None
            user.session_version = 2
            db.session.commit()
            assert load_user(uid) is None
            assert load_user(f'{uid}:2') is not None

    def test_unauthenticated_forgot_password_preserves_active_token(self, app, client):
        from flask import g
        client.post('/api/auth/register', json={'username': 'victim', 'password': 'pass123'})
        token = issue_reset_token(app, 'victim')
        g.pop('_login_user', None)

        spam = client.post('/api/auth/forgot-password', json={'username': 'victim'})
        assert spam.status_code == 200

        reset_res = client.post('/api/auth/reset-password', json={
            'username': 'victim',
            'token': token,
            'new_password': 'recovered123',
        })
        assert reset_res.status_code == 200

    def test_income_rejects_boolean_job_id(self, auth_client, sample_job):
        res = auth_client.post('/api/income', json={
            'job_id': True, 'date': '2026-04-10', 'amount': 100
        })
        assert res.status_code == 400
        assert res.get_json()['error'] == 'Invalid job_id'

        created = auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-10', 'amount': 100
        }).get_json()
        upd = auth_client.put(f"/api/income/{created['id']}", json={
            'job_id': True, 'date': '2026-04-10', 'amount': 120
        })
        assert upd.status_code == 400
        assert upd.get_json()['error'] == 'Invalid job_id'

    def test_job_validates_hours_and_rejects_booleans(self, auth_client, sample_job):
        assert auth_client.post('/api/jobs', json={
            'name': 'Overtime', 'hourly_rate': 100, 'hours_per_day': 25
        }).status_code == 400
        assert auth_client.post('/api/jobs', json={
            'name': 'BoolRate', 'hourly_rate': False, 'hours_per_day': 8
        }).status_code == 400
        assert auth_client.post('/api/jobs', json={
            'name': 'BoolHours', 'hourly_rate': 100, 'hours_per_day': True
        }).status_code == 400
        assert auth_client.put(f"/api/jobs/{sample_job['id']}", json={
            'hours_per_day': 24.5
        }).status_code == 400
        assert auth_client.put(f"/api/jobs/{sample_job['id']}", json={
            'hourly_rate': False
        }).status_code == 400

    def test_note_content_limit_and_strict_pinned(self, auth_client):
        too_big = auth_client.post('/api/notes', json={
            'title': 'Huge', 'content': 'x' * 100001
        })
        assert too_big.status_code == 400
        bad_pin = auth_client.post('/api/notes', json={
            'title': 'BadPin', 'content': 'ok', 'pinned': 'false'
        })
        assert bad_pin.status_code == 400

        created = auth_client.post('/api/notes', json={'title': 'Ok', 'content': 'ok'}).get_json()
        assert auth_client.put(f"/api/notes/{created['id']}", json={'content': 'y' * 100001}).status_code == 400
        assert auth_client.put(f"/api/notes/{created['id']}", json={'pinned': 'true'}).status_code == 400

    def test_expense_put_returns_created_at(self, auth_client):
        created = auth_client.post('/api/expenses', json={
            'date': '2026-04-10', 'amount': 50, 'description': 'Coffee', 'expense_type': 'daily'
        }).get_json()
        updated = auth_client.put(f"/api/expenses/{created['id']}", json={'amount': 65})
        assert updated.status_code == 200
        body = updated.get_json()
        assert body['amount'] == 65.0
        assert body['created_at'] == created['created_at']

    def test_admin_users_pagination(self, app, admin_client):
        with app.app_context():
            hashed = bcrypt.generate_password_hash('pass1234').decode('utf-8')
            for i in range(3):
                db.session.add(User(username=f'paged_{i}', password_hash=hashed, role='user'))
            db.session.commit()

        res = admin_client.get('/api/admin/users?limit=2&offset=1')
        assert res.status_code == 200
        assert res.headers.get('X-Total-Count') == '4'
        assert len(res.get_json()) == 2
        assert admin_client.get('/api/admin/users?limit=0').status_code == 400

    def test_db_indexes_and_idempotent_migrations(self, app):
        from sqlalchemy import inspect as sa_inspect
        from db_init import _ensure_performance_indexes, _migrate_user_session_version

        with app.app_context():
            _migrate_user_session_version()
            _ensure_performance_indexes()
            inspector = sa_inspect(db.engine)
            income_indexes = {idx['name'] for idx in inspector.get_indexes('income_record')}
            expense_indexes = {idx['name'] for idx in inspector.get_indexes('expense')}
            assert 'ix_income_record_user_date' in income_indexes
            assert 'ix_expense_user_date' in expense_indexes

    def test_dashboard_summary_single_month_kpis(self, auth_client, sample_job):
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-03-15', 'amount': 1000
        })
        auth_client.post('/api/income', json={
            'job_id': sample_job['id'], 'date': '2026-04-15', 'amount': 1500
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-03-20', 'amount': 200, 'description': 'March bill', 'expense_type': 'bills'
        })
        auth_client.post('/api/expenses', json={
            'date': '2026-04-20', 'amount': 300, 'description': 'April bill', 'expense_type': 'bills'
        })
        res = auth_client.get('/api/dashboard/summary?month=2026-04&today=2026-04-20&months=1')
        assert res.status_code == 200
        data = res.get_json()
        assert len(data['cashflow']) == 1
        assert data['kpis']['income']['total'] == 1500.0
        assert data['kpis']['income']['previous'] == 1000.0
        assert data['kpis']['expenses']['total'] == 300.0
        assert data['kpis']['expenses']['previous'] == 200.0
        assert data['kpis']['expenses']['count'] == 1
