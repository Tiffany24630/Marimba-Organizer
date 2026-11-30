from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import settings

class Base(DeclarativeBase): 
    pass

def _sqlalchemy_url(url: str) -> str:
    # requirements.txt instala psycopg v3; SQLAlchemy usa psycopg2 por
    # defecto cuando recibe el esquema genérico postgresql://.
    if url.startswith('postgresql://'):
        return 'postgresql+psycopg://' + url[len('postgresql://'):]
    return url

database_url = _sqlalchemy_url(settings.database_url)
connect_args={"check_same_thread":False} if database_url.startswith("sqlite") else {}
engine=create_engine(database_url, future=True, connect_args=connect_args)
SessionLocal=sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

def get_db():
    db=SessionLocal()
    
    try: yield db
    finally: db.close()
