"""Prepares the database when the app starts, for both SQLite and Supabase (Postgres)."""
from sqlalchemy import JSON, String, event, text

from extensions import db


def create_tables():
    """Create missing tables. On Supabase, also close them to its public web API."""
    db.create_all()
    if db.engine.dialect.name != "postgresql":
        return
    with db.engine.begin() as connection:
        open_tables = connection.execute(text(
            "SELECT relname FROM pg_class WHERE relkind = 'r' AND NOT relrowsecurity"
            " AND relnamespace = current_schema()::regnamespace"
        )).scalars().all()
        for table in db.metadata.tables:
            if table in open_tables:
                connection.execute(text(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY'))


def _without_nul(value):
    """Postgres refuses the character NUL, which some PDF files contain"""
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, list):
        return [_without_nul(item) for item in value]
    if isinstance(value, dict):
        return {_without_nul(key): _without_nul(item) for key, item in value.items()}
    return value


@event.listens_for(db.Model, "before_insert", propagate=True)
@event.listens_for(db.Model, "before_update", propagate=True)
def fit_columns(mapper, connection, record):
    """SQLite stores any text; Postgres refuses text longer than its column, so shorten it"""
    for attribute in mapper.column_attrs:
        column = attribute.columns[0]
        value = record.__dict__.get(attribute.key)
        if isinstance(value, str) or (value is not None and isinstance(column.type, JSON)):
            fitted = _without_nul(value)
            limit = getattr(column.type, "length", None) if isinstance(column.type, String) else None
            # A shortened email or username could match another person's, so leave those alone
            if limit and not column.unique:
                fitted = fitted[:limit]
            if fitted != value:
                setattr(record, attribute.key, fitted)
