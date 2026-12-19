from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql+psycopg2://cybershield:CHANGE_ME@localhost:5432/cybershield"
    JWT_SECRET_KEY: str = "CHANGE_ME_USE_ENV_SECRET"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720

    BERT_MODEL_DIR: str = "../ai_model/saved_model"
    GANACHE_RPC_URL: str = ""
    GANACHE_PRIVATE_KEY: str = ""
    EVIDENCE_CONTRACT_ADDRESS: str = ""
    YOUTUBE_API_KEY: str = ""
    YOUTUBE_RETENTION_DAYS: int = 30
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_BYTES: int = 25 * 1024 * 1024


settings = Settings()
