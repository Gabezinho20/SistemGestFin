import sqlite3
import os

DATABASE_URL = os.environ.get('DATABASE_URL')

# Try importing psycopg2 for PostgreSQL support
try:
    import psycopg2
    from psycopg2 import extras
    from psycopg2 import IntegrityError as PgIntegrityError
    DB_INTEGRITY_ERRORS = (sqlite3.IntegrityError, PgIntegrityError)
except ImportError:
    psycopg2 = None
    DB_INTEGRITY_ERRORS = (sqlite3.IntegrityError,)

DATABASE_PATH = os.path.join(os.path.dirname(__file__), 'finance.db')

def is_postgres():
    return bool(DATABASE_URL and DATABASE_URL.strip())

class PgCursorWrapper:
    """
    Wrapper for psycopg2 cursor to provide standard interface:
    - Automatically converts ? placeholder to %s
    - Sets lastrowid on INSERT with RETURNING id
    - Returns dictionaries on fetchone / fetchall
    """
    def __init__(self, raw_cursor):
        self._cursor = raw_cursor
        self.lastrowid = None

    def execute(self, query, params=None):
        pg_query = query.replace('?', '%s')
        clean_upper = pg_query.strip().upper()
        
        # If this is an INSERT statement without RETURNING, append RETURNING id
        if clean_upper.startswith('INSERT INTO') and 'RETURNING' not in clean_upper:
            pg_query = pg_query.rstrip().rstrip(';') + ' RETURNING id;'
            if params is not None:
                self._cursor.execute(pg_query, params)
            else:
                self._cursor.execute(pg_query)
            try:
                row = self._cursor.fetchone()
                if row:
                    self.lastrowid = row['id'] if isinstance(row, dict) else row[0]
            except Exception:
                self.lastrowid = None
            return self

        if params is not None:
            self._cursor.execute(pg_query, params)
        else:
            self._cursor.execute(pg_query)
        return self

    def fetchone(self):
        row = self._cursor.fetchone()
        if row is None:
            return None
        return dict(row)

    def fetchall(self):
        rows = self._cursor.fetchall()
        return [dict(r) for r in rows]

    def close(self):
        self._cursor.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()

    @property
    def rowcount(self):
        return self._cursor.rowcount

class PgConnectionWrapper:
    def __init__(self, raw_conn):
        self._conn = raw_conn

    def cursor(self):
        raw_cur = self._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        return PgCursorWrapper(raw_cur)

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        self._conn.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type:
            self.rollback()
        else:
            self.commit()
        self.close()

def get_db_connection():
    if is_postgres():
        db_url = DATABASE_URL
        # Render / Heroku compatibility for URL prefix
        if db_url.startswith('postgres://'):
            db_url = db_url.replace('postgres://', 'postgresql://', 1)
        raw_conn = psycopg2.connect(db_url)
        return PgConnectionWrapper(raw_conn)
    else:
        conn = sqlite3.connect(DATABASE_PATH)
        conn.row_factory = sqlite3.Row
        return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    if is_postgres():
        # PostgreSQL schema
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(255) UNIQUE NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                recovery_answer VARCHAR(255) NOT NULL
            )
        ''')
        
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS transactions (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
                type VARCHAR(50) NOT NULL,
                amount DOUBLE PRECISION NOT NULL,
                category VARCHAR(100) NOT NULL,
                date VARCHAR(20) NOT NULL,
                description VARCHAR(255) NOT NULL,
                is_recurring INTEGER DEFAULT 0,
                installments_total INTEGER DEFAULT 1,
                payment_method VARCHAR(50) DEFAULT 'Pix',
                created_at VARCHAR(50) DEFAULT TO_CHAR(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
            )
        ''')
        
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS loans (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
                description VARCHAR(255) NOT NULL,
                due_date VARCHAR(20) NOT NULL,
                installments_total INTEGER NOT NULL,
                installments_paid INTEGER DEFAULT 0,
                total_amount DOUBLE PRECISION NOT NULL,
                status VARCHAR(50) DEFAULT 'active'
            )
        ''')
        
        conn.commit()
        conn.close()
        print("Banco de dados PostgreSQL inicializado com sucesso.")
    else:
        # SQLite schema
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                recovery_answer TEXT NOT NULL
            )
        ''')
        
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
        print("Banco de dados SQLite inicializado com sucesso.")

if __name__ == '__main__':
    init_db()
