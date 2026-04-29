from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "MarketPulse AI"
    app_env: str = "dev"
    log_level: str = "INFO"

    firecrawl_api_key: str = ""
    firecrawl_base_url: str = "https://api.firecrawl.dev/v1"

    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"

    data_file_path: str = "data/snapshots.json"
    sqlite_db_path: str = "data/marketpulse.db"
    faiss_index_path: str = "data/faiss.index"
    demo_price_simulation: bool = False
    demo_price_max_step_pct: float = 0.08

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
