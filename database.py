import sqlite3
import os

DATABASE_PATH = os.path.join(os.path.dirname(__file__), 'finance.db')

def get_db_connection():
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Create users table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            recovery_answer TEXT NOT NULL
        )
    ''')
    
    # Create transactions table (Updated with payment_method and created_at)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            type TEXT NOT NULL,
            amount REAL NOT NULL,
            category TEXT NOT NULL,
            date TEXT NOT NULL,
            description TEXT NOT NULL,
            is_recurring INTEGER DEFAULT 0,
            installments_total INTEGER DEFAULT 1,
            payment_method TEXT DEFAULT 'Pix',
            created_at TEXT DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )
    ''')

    # Create loans table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS loans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            description TEXT NOT NULL,
            due_date TEXT NOT NULL,
            installments_total INTEGER NOT NULL,
            installments_paid INTEGER DEFAULT 0,
            total_amount REAL NOT NULL,
            status TEXT DEFAULT 'active',
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )
    ''')
    
    # Migration Check: dynamically add columns to existing DB if missing
    cursor.execute("PRAGMA table_info(transactions)")
    columns = [row['name'] for row in cursor.fetchall()]
    
    if 'payment_method' not in columns:
        cursor.execute("ALTER TABLE transactions ADD COLUMN payment_method TEXT DEFAULT 'Pix'")
        print("Migração: Coluna 'payment_method' adicionada.")
        
    if 'created_at' not in columns:
        cursor.execute("ALTER TABLE transactions ADD COLUMN created_at TEXT DEFAULT (datetime('now', 'localtime'))")
        print("Migração: Coluna 'created_at' adicionada.")
        
    conn.commit()
    conn.close()
    print("Banco de dados inicializado com sucesso.")

if __name__ == '__main__':
    init_db()
