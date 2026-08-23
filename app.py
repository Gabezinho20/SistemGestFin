from flask import Flask, request, jsonify, session
import os
import hashlib
from datetime import datetime, date, timedelta
import calendar
import sqlite3
from database import get_db_connection, init_db, DB_INTEGRITY_ERRORS

app = Flask(__name__, static_folder='static', static_url_path='')
app.secret_key = 'super_secret_session_key_for_personal_finance_app'

# Hash password using SHA-256
def hash_password(password):
    return hashlib.sha256(password.encode('utf-8')).hexdigest()

# Initialize Database on startup
init_db()

# Ensure default admin user is present for convenience
def seed_default_user():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM users WHERE username = ?', ('admin',))
    if not cursor.fetchone():
        cursor.execute(
            'INSERT INTO users (username, password_hash, recovery_answer) VALUES (?, ?, ?)',
            ('admin', hash_password('admin123'), 'segredo')
        )
        conn.commit()
    conn.close()

seed_default_user()

# Serve Frontend Root
@app.route('/')
def index():
    return app.send_static_file('index.html')

# Authentication Endpoints
@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')
    recovery_answer = data.get('recovery_answer', '').strip().lower()
    
    if not username or not password or not recovery_answer:
        return jsonify({'error': 'Todos os campos são obrigatórios.'}), 400
        
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            'INSERT INTO users (username, password_hash, recovery_answer) VALUES (?, ?, ?)',
            (username, hash_password(password), recovery_answer)
        )
        conn.commit()
        # Automatically log in the user
        cursor.execute('SELECT * FROM users WHERE username = ?', (username,))
        user = cursor.fetchone()
        session['user_id'] = user['id']
        session['username'] = user['username']
        return jsonify({'success': 'Usuário cadastrado com sucesso!', 'username': username}), 201
    except DB_INTEGRITY_ERRORS:
        return jsonify({'error': 'Este nome de usuário já está em uso.'}), 400
    finally:
        conn.close()

@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')
    
    if not username or not password:
        return jsonify({'error': 'Preencha todos os campos.'}), 400
        
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM users WHERE username = ?', (username,))
    user = cursor.fetchone()
    conn.close()
    
    if user and user['password_hash'] == hash_password(password):
        session['user_id'] = user['id']
        session['username'] = user['username']
        return jsonify({'success': 'Login efetuado com sucesso!', 'username': user['username']}), 200
        
    return jsonify({'error': 'Usuário ou senha incorretos.'}), 401

@app.route('/api/auth/forgot-password', methods=['POST'])
def forgot_password():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    recovery_answer = data.get('recovery_answer', '').strip().lower()
    new_password = data.get('new_password', '')
    
    if not username or not recovery_answer or not new_password:
        return jsonify({'error': 'Todos os campos são obrigatórios.'}), 400
        
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM users WHERE username = ?', (username,))
    user = cursor.fetchone()
    
    if not user:
        conn.close()
        return jsonify({'error': 'Usuário não encontrado.'}), 404
        
    if user['recovery_answer'] == recovery_answer:
        cursor.execute(
            'UPDATE users SET password_hash = ? WHERE id = ?',
            (hash_password(new_password), user['id'])
        )
        conn.commit()
        conn.close()
        return jsonify({'success': 'Senha redefinida com sucesso!'}), 200
        
    conn.close()
    return jsonify({'error': 'Resposta de segurança incorreta.'}), 401

@app.route('/api/auth/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'success': 'Deslogado com sucesso!'}), 200

@app.route('/api/auth/status', methods=['GET'])
def auth_status():
    if 'user_id' in session:
        return jsonify({'logged_in': True, 'username': session['username']}), 200
    return jsonify({'logged_in': False}), 200


# Transaction Engine and Range-based Projection
def parse_date(date_str):
    return datetime.strptime(date_str, '%Y-%m-%d').date()

def get_projected_transactions_range(user_id, start_date, end_date):
    """
    Projects all transactions (including recurring/installments) that fall between start_date and end_date.
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM transactions WHERE user_id = ?', (user_id,))
    rows = cursor.fetchall()
    conn.close()
    
    projected = []
    
    for row in rows:
        t_id = row['id']
        t_type = row['type']
        t_amount = float(row['amount'])
        t_category = row['category']
        t_date_str = row['date']
        t_desc = row['description']
        is_rec = row['is_recurring']
        inst_total = row['installments_total']
        payment_method = row['payment_method'] if 'payment_method' in row.keys() else 'Pix'
        created_at = row['created_at'] if 'created_at' in row.keys() else ''
        
        try:
            t_start_date = parse_date(t_date_str)
        except ValueError:
            continue
            
        if is_rec == 0:
            # Simple transaction
            if start_date <= t_start_date <= end_date:
                projected.append({
                    'id': t_id,
                    'type': t_type,
                    'amount': t_amount,
                    'category': t_category,
                    'date': t_date_str,
                    'description': t_desc,
                    'is_recurring': False,
                    'installment_info': None,
                    'payment_method': payment_method,
                    'created_at': created_at
                })
        else:
            # Recurring transaction (either continuous or installment based)
            # We project occurrence dates month by month
            k = 0
            while True:
                # Add k months to t_start_date
                y_offset = (t_start_date.month + k - 1) // 12
                m_offset = (t_start_date.month + k - 1) % 12 + 1
                proj_year = t_start_date.year + y_offset
                proj_month = m_offset
                
                # Check bounds for installments
                if inst_total > 1 and k >= inst_total:
                    break
                    
                # Adjust day for end of month (e.g. 31st of Jan -> 28th of Feb)
                last_day = calendar.monthrange(proj_year, proj_month)[1]
                proj_day = min(t_start_date.day, last_day)
                
                proj_date = date(proj_year, proj_month, proj_day)
                
                # If occurrence date is beyond end_date, stop projecting
                if proj_date > end_date:
                    break
                    
                # If occurrence date is in our target range, include it
                if proj_date >= start_date:
                    if inst_total == 0:
                        inst_info = "Recorrente"
                        desc = t_desc
                    else:
                        inst_info = f"Parc. {k+1}/{inst_total}"
                        desc = f"{t_desc} ({k+1}/{inst_total})"
                        
                    projected.append({
                        'id': t_id,
                        'type': t_type,
                        'amount': t_amount,
                        'category': t_category,
                        'date': proj_date.strftime('%Y-%m-%d'),
                        'description': desc,
                        'is_recurring': True,
                        'installment_info': inst_info,
                        'payment_method': payment_method,
                        'created_at': created_at
                    })
                k += 1
                
    # Sort by date descending, then ID descending
    projected.sort(key=lambda x: (x['date'], x['id']), reverse=True)
    return projected

# Transactions API
@app.route('/api/transactions', methods=['GET', 'POST'])
def manage_transactions():
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado. Por favor faça login.'}), 401
        
    user_id = session['user_id']
    
    if request.method == 'POST':
        data = request.get_json() or {}
        t_type = data.get('type') # 'income' or 'expense'
        amount = data.get('amount')
        category = data.get('category', 'Outros')
        date_str = data.get('date') # YYYY-MM-DD
        description = data.get('description', '').strip()
        is_recurring = data.get('is_recurring', False)
        installments_total = data.get('installments_total', 1)
        payment_method = data.get('payment_method', 'Pix')
        
        if not t_type or not amount or not date_str or not description:
            return jsonify({'error': 'Preencha todos os campos obrigatórios.'}), 400
            
        try:
            amount = float(amount)
            if amount <= 0:
                raise ValueError
        except ValueError:
            return jsonify({'error': 'O valor deve ser um número positivo.'}), 400
            
        try:
            # Validate date format
            parse_date(date_str)
        except ValueError:
            return jsonify({'error': 'Formato de data inválido. Use AAAA-MM-DD.'}), 400
            
        # Standardize parameters
        is_rec_val = 1 if is_recurring else 0
        inst_total_val = int(installments_total) if is_recurring else 1
        
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            '''INSERT INTO transactions 
               (user_id, type, amount, category, date, description, is_recurring, installments_total, payment_method) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)''',
            (user_id, t_type, amount, category, date_str, description, is_rec_val, inst_total_val, payment_method)
        )
        conn.commit()
        # Fetch the newly inserted transaction details
        new_id = cursor.lastrowid
        cursor.execute('SELECT * FROM transactions WHERE id = ?', (new_id,))
        t_row = cursor.fetchone()
        conn.close()
        
        return jsonify({
            'success': 'Lançamento adicionado com sucesso!',
            'transaction': {
                'id': t_row['id'],
                'type': t_row['type'],
                'amount': float(t_row['amount']),
                'category': t_row['category'],
                'date': t_row['date'],
                'description': t_row['description'],
                'is_recurring': bool(t_row['is_recurring']),
                'installment_info': 'Recorrente' if t_row['installments_total'] == 0 else (f"Parc. 1/{t_row['installments_total']}" if t_row['is_recurring'] else None),
                'payment_method': t_row['payment_method'],
                'created_at': t_row['created_at']
            }
        }), 201
        
    # GET method: Fetch projected transactions with filters
    start_date_str = request.args.get('start_date')
    end_date_str = request.args.get('end_date')
    
    # Defaults to current month
    today = date.today()
    if not start_date_str or not end_date_str:
        start_date = date(today.year, today.month, 1)
        end_date = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])
    else:
        try:
            start_date = parse_date(start_date_str)
            end_date = parse_date(end_date_str)
        except ValueError:
            return jsonify({'error': 'Formatos de datas inválidos.'}), 400
            
    transactions = get_projected_transactions_range(user_id, start_date, end_date)
    
    # Apply filters dynamically in Python
    t_type_filter = request.args.get('type') # 'expense', 'income', or 'all'
    description_filter = request.args.get('description')
    category_filter = request.args.get('category')
    payment_filter = request.args.get('payment_method')
    min_amount = request.args.get('min_amount', type=float)
    max_amount = request.args.get('max_amount', type=float)
    
    filtered = []
    for t in transactions:
        # 1. Filter by transaction type
        if t_type_filter and t_type_filter != 'all':
            if t['type'] != t_type_filter:
                continue
                
        # 2. Filter by description substring
        if description_filter:
            if description_filter.lower() not in t['description'].lower():
                continue
                
        # 3. Filter by category
        if category_filter and category_filter != 'all':
            if t['category'] != category_filter:
                continue
                
        # 4. Filter by payment method
        if payment_filter and payment_filter != 'all':
            if t['payment_method'] != payment_filter:
                continue
                
        # 5. Filter by amount range
        if min_amount is not None:
            if t['amount'] < min_amount:
                continue
        if max_amount is not None:
            if t['amount'] > max_amount:
                continue
                
        filtered.append(t)
        
    return jsonify(filtered), 200

@app.route('/api/transactions/<int:t_id>', methods=['DELETE'])
def delete_transaction(t_id):
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado.'}), 401
        
    user_id = session['user_id']
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verify ownership before deletion
    cursor.execute('SELECT * FROM transactions WHERE id = ? AND user_id = ?', (t_id, user_id))
    transaction = cursor.fetchone()
    
    if not transaction:
        conn.close()
        return jsonify({'error': 'Lançamento não encontrado ou não pertence a você.'}), 404
        
    cursor.execute('DELETE FROM transactions WHERE id = ?', (t_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': 'Lançamento excluído com sucesso!'}), 200

@app.route('/api/transactions/<int:t_id>', methods=['PUT'])
def update_transaction(t_id):
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado. Por favor faça login.'}), 401
        
    user_id = session['user_id']
    data = request.get_json() or {}
    
    description = data.get('description', '').strip()
    amount = data.get('amount')
    date_str = data.get('date', '').strip()
    category = data.get('category', '').strip()
    payment_method = data.get('payment_method', '').strip()
    is_recurring = data.get('is_recurring', False)
    installments_total = data.get('installments_total', 1)
    
    if not description:
        return jsonify({'error': 'A descrição não pode ficar vazia.'}), 400
    if amount is None or str(amount).strip() == '':
        return jsonify({'error': 'O valor não pode ficar vazio.'}), 400
    try:
        amount = float(amount)
        if amount <= 0:
            return jsonify({'error': 'O valor deve ser um número positivo.'}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'O valor deve ser um número válido.'}), 400
        
    if not date_str:
        return jsonify({'error': 'A data não pode ficar vazia.'}), 400
    try:
        parse_date(date_str)
    except ValueError:
        return jsonify({'error': 'Formato de data inválido. Use AAAA-MM-DD.'}), 400
        
    if not category:
        return jsonify({'error': 'A categoria não pode ficar vazia.'}), 400
    if not payment_method:
        return jsonify({'error': 'A forma de pagamento não pode ficar vazia.'}), 400
        
    is_rec_val = 1 if is_recurring else 0
    inst_total_val = int(installments_total) if is_recurring else 1
    
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM transactions WHERE id = ? AND user_id = ?', (t_id, user_id))
    transaction = cursor.fetchone()
    
    if not transaction:
        conn.close()
        return jsonify({'error': 'Lançamento não encontrado ou não pertence a você.'}), 404
        
    cursor.execute(
        '''UPDATE transactions 
           SET description = ?, amount = ?, date = ?, category = ?, payment_method = ?, is_recurring = ?, installments_total = ?
           WHERE id = ? AND user_id = ?''',
        (description, amount, date_str, category, payment_method, is_rec_val, inst_total_val, t_id, user_id)
    )
    conn.commit()
    conn.close()
    
    return jsonify({'success': 'Lançamento atualizado com sucesso!'}), 200



# Loans / Debts API
@app.route('/api/loans', methods=['GET', 'POST'])
def manage_loans():
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado. Por favor faça login.'}), 401
        
    user_id = session['user_id']
    
    if request.method == 'POST':
        data = request.get_json() or {}
        description = data.get('description', '').strip()
        due_date = data.get('due_date', '').strip()
        installments_total = data.get('installments_total')
        installments_paid = data.get('installments_paid', 0)
        total_amount = data.get('total_amount')
        
        if not description or not due_date or installments_total is None or total_amount is None:
            return jsonify({'error': 'Preencha todos os campos obrigatórios.'}), 400
            
        try:
            installments_total = int(installments_total)
            installments_paid = int(installments_paid)
            if installments_total <= 0 or installments_paid < 0:
                raise ValueError
        except ValueError:
            return jsonify({'error': 'A quantidade de parcelas deve ser um número inteiro válido.'}), 400
            
        try:
            total_amount = float(total_amount)
            if total_amount <= 0:
                raise ValueError
        except ValueError:
            return jsonify({'error': 'O valor total deve ser um número positivo.'}), 400
            
        try:
            parse_date(due_date)
        except ValueError:
            return jsonify({'error': 'Formato de data inválido. Use AAAA-MM-DD.'}), 400
            
        status = 'paid' if installments_paid >= installments_total else 'active'
        
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            '''INSERT INTO loans 
               (user_id, description, due_date, installments_total, installments_paid, total_amount, status) 
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (user_id, description, due_date, installments_total, installments_paid, total_amount, status)
        )
        conn.commit()
        new_id = cursor.lastrowid
        cursor.execute('SELECT * FROM loans WHERE id = ?', (new_id,))
        loan_row = cursor.fetchone()
        conn.close()
        
        loan_dict = dict(loan_row)
        loan_dict['total_amount'] = float(loan_dict['total_amount'])
        return jsonify({
            'success': 'Empréstimo cadastrado com sucesso!',
            'loan': loan_dict
        }), 201
        
    # GET method
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM loans WHERE user_id = ? ORDER BY due_date DESC, id DESC', (user_id,))
    rows = cursor.fetchall()
    conn.close()
    
    loans = []
    for row in rows:
        d = dict(row)
        d['total_amount'] = float(d['total_amount'])
        loans.append(d)
    return jsonify(loans), 200

@app.route('/api/loans/<int:loan_id>', methods=['PUT', 'DELETE'])
def detail_loan(loan_id):
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado.'}), 401
        
    user_id = session['user_id']
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute('SELECT * FROM loans WHERE id = ? AND user_id = ?', (loan_id, user_id))
    loan = cursor.fetchone()
    
    if not loan:
        conn.close()
        return jsonify({'error': 'Empréstimo não encontrado ou não pertence a você.'}), 404
        
    if request.method == 'DELETE':
        cursor.execute('DELETE FROM loans WHERE id = ?', (loan_id,))
        conn.commit()
        conn.close()
        return jsonify({'success': 'Empréstimo excluído com sucesso!'}), 200
        
    # PUT method
    data = request.get_json() or {}
    description = data.get('description', '').strip()
    due_date = data.get('due_date', '').strip()
    installments_total = data.get('installments_total')
    installments_paid = data.get('installments_paid')
    total_amount = data.get('total_amount')
    status = data.get('status', 'active')
    
    if not description or not due_date or installments_total is None or total_amount is None or installments_paid is None:
        conn.close()
        return jsonify({'error': 'Preencha todos os campos obrigatórios.'}), 400
        
    try:
        installments_total = int(installments_total)
        installments_paid = int(installments_paid)
        if installments_total <= 0 or installments_paid < 0:
            raise ValueError
    except ValueError:
        conn.close()
        return jsonify({'error': 'A quantidade de parcelas deve ser um número inteiro válido.'}), 400
        
    try:
        total_amount = float(total_amount)
        if total_amount <= 0:
            raise ValueError
    except ValueError:
        conn.close()
        return jsonify({'error': 'O valor total deve ser um número positivo.'}), 400
        
    try:
        parse_date(due_date)
    except ValueError:
        conn.close()
        return jsonify({'error': 'Formato de data inválido. Use AAAA-MM-DD.'}), 400
        
    # Auto-status calculation or override
    if installments_paid >= installments_total:
        status = 'paid'
    else:
        status = 'active'
        
    cursor.execute(
        '''UPDATE loans 
           SET description = ?, due_date = ?, installments_total = ?, installments_paid = ?, total_amount = ?, status = ?
           WHERE id = ? AND user_id = ?''',
        (description, due_date, installments_total, installments_paid, total_amount, status, loan_id, user_id)
    )
    conn.commit()
    conn.close()
    return jsonify({'success': 'Empréstimo atualizado com sucesso!'}), 200

@app.route('/api/loans/<int:loan_id>/pay', methods=['POST'])
def pay_loan_installment(loan_id):
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado.'}), 401
        
    user_id = session['user_id']
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute('SELECT * FROM loans WHERE id = ? AND user_id = ?', (loan_id, user_id))
    loan = cursor.fetchone()
    
    if not loan:
        conn.close()
        return jsonify({'error': 'Empréstimo não encontrado ou não pertence a você.'}), 404
        
    paid = loan['installments_paid']
    total = loan['installments_total']
    
    if paid >= total:
        conn.close()
        return jsonify({'error': 'Este empréstimo já está totalmente quitado!'}), 400
        
    new_paid = paid + 1
    new_status = 'paid' if new_paid >= total else 'active'
    
    cursor.execute(
        'UPDATE loans SET installments_paid = ?, status = ? WHERE id = ?',
        (new_paid, new_status, loan_id)
    )
    conn.commit()
    conn.close()
    
    return jsonify({
        'success': f'Parcela {new_paid}/{total} paga com sucesso!',
        'installments_paid': new_paid,
        'status': new_status
    }), 200



# Dashboard Statistics Summary
@app.route('/api/dashboard/summary', methods=['GET'])
def dashboard_summary():
    if 'user_id' not in session:
        return jsonify({'error': 'Não autorizado.'}), 401
        
    user_id = session['user_id']
    start_date_str = request.args.get('start_date')
    end_date_str = request.args.get('end_date')
    
    today = date.today()
    if not start_date_str or not end_date_str:
        # Default to current month
        start_date = date(today.year, today.month, 1)
        end_date = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])
    else:
        try:
            start_date = parse_date(start_date_str)
            end_date = parse_date(end_date_str)
        except ValueError:
            return jsonify({'error': 'Formatos de datas de filtro inválidos.'}), 400
            
    # Get all active projected transactions for this range
    transactions_for_range = get_projected_transactions_range(user_id, start_date, end_date)
    
    # 1. Calculate Incomes and Expenses in this period
    period_income = sum(t['amount'] for t in transactions_for_range if t['type'] == 'income')
    period_expense = sum(t['amount'] for t in transactions_for_range if t['type'] == 'expense')
    
    # 2. Calculate Available Balance (Overall historical balance up to end_date)
    overall_income = 0
    overall_expense = 0
    
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT MIN(date) as min_date FROM transactions WHERE user_id = ?', (user_id,))
    row = cursor.fetchone()
    conn.close()
    
    if row and row['min_date']:
        try:
            db_min_date = parse_date(row['min_date'])
            # Start historical sum from whichever is earlier: the first db date or the query start date
            history_start = min(db_min_date, start_date)
        except ValueError:
            history_start = start_date
    else:
        history_start = start_date
        
    # Project everything from historical start date to end_date
    historical_all = get_projected_transactions_range(user_id, history_start, end_date)
    for t in historical_all:
        t_date = parse_date(t['date'])
        # Sum only if occurrence is in the past or today (realistic current balance)
        if t_date <= today:
            if t['type'] == 'income':
                overall_income += t['amount']
            else:
                overall_expense += t['amount']
                
    available_balance = overall_income - overall_expense
    
    # 3. Category leakage distribution for the period
    category_data = {}
    for t in transactions_for_range:
        if t['type'] == 'expense':
            cat = t['category']
            category_data[cat] = category_data.get(cat, 0) + t['amount']
            
    # 4. Weekly expenses breakdown (segmenting the date range into 4 equal parts)
    weekly_expenses = [0.0, 0.0, 0.0, 0.0]
    total_days = (end_date - start_date).days
    
    if total_days > 0:
        segment_len = total_days / 4
        for t in transactions_for_range:
            if t['type'] == 'expense':
                t_date = parse_date(t['date'])
                days_diff = (t_date - start_date).days
                segment = min(int(days_diff / segment_len), 3)
                weekly_expenses[segment] += t['amount']
    else:
        # Single day range, place all expenses in the first slot
        weekly_expenses[0] = period_expense
        
    # 5. Last 6 months comparison leading up to end_date
    six_months_labels = []
    six_months_incomes = []
    six_months_expenses = []
    
    temp_yr, temp_mo = end_date.year, end_date.month
    months_list = []
    for _ in range(6):
        months_list.append((temp_yr, temp_mo))
        if temp_mo == 1:
            temp_mo = 12
            temp_yr -= 1
        else:
            temp_mo -= 1
    months_list.reverse()
    
    pt_months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]
    
    for y, m in months_list:
        six_months_labels.append(f"{pt_months[m-1]}/{str(y)[2:]}")
        m_start = date(y, m, 1)
        m_end = date(y, m, calendar.monthrange(y, m)[1])
        m_trans = get_projected_transactions_range(user_id, m_start, m_end)
        
        six_months_incomes.append(sum(t['amount'] for t in m_trans if t['type'] == 'income'))
        six_months_expenses.append(sum(t['amount'] for t in m_trans if t['type'] == 'expense'))
        
    # Active loans metrics
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as active_count, SUM(total_amount) as active_total FROM loans WHERE user_id = ? AND status = 'active'", (user_id,))
    loan_row = cursor.fetchone()
    conn.close()
    
    active_loans_count = int(loan_row['active_count']) if loan_row and loan_row['active_count'] else 0
    active_loans_total = float(loan_row['active_total']) if loan_row and loan_row['active_total'] else 0.0
        
    return jsonify({
        'available_balance': available_balance,
        'monthly_income': period_income,
        'monthly_expense': period_expense,
        'category_data': category_data,
        'weekly_expenses': weekly_expenses,
        'history_6m': {
            'labels': six_months_labels,
            'incomes': six_months_incomes,
            'expenses': six_months_expenses
        },
        'active_loans_count': active_loans_count,
        'active_loans_total': active_loans_total
    }), 200

if __name__ == '__main__':
    app.run(debug=True, port=5000)
