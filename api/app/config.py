import re
from urllib.parse import parse_qs, quote, urlsplit

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(hide_input_in_errors=True)
    database_url: str = "postgresql://sor:local-dev-only@localhost:5433/sor"
    # On AWS, ECS injects the RDS credentials from Secrets Manager as DB_* variables; when DB_HOST
    # is set the URL is built from them (TLS required) and DATABASE_URL is ignored.
    db_host: str = ""
    db_port: int = 5432
    db_name: str = "sor"
    db_user: str = ""
    db_password: str = ""
    # "cognito" (default, fails closed) or "dev" (local only: everyone is an admin)
    auth_mode: str = "cognito"
    cognito_region: str = "us-east-1"
    cognito_user_pool_id: str = ""
    cognito_client_id: str = ""
    admin_group: str = "admin"
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    showcase_ai_data_approved: bool = False
    snapshot_dir: str = "data/local/license_snapshots"

    # Accounts. auth_mode: "cognito" (default, fails closed), "local" (local dev issuer + real
    # users table, for development and tests) or "dev" (no auth at all: everyone is an admin).
    # Phase 5 changes only the issuer, client id and JWKS URL to Cognito's.
    auth_issuer: str = ""  # empty: Cognito's URL for the pool; in local mode the dev issuer
    auth_jwks_url: str = ""  # empty: <issuer>/.well-known/jwks.json
    auth_token_minutes: int = 60
    dev_issuer_key_path: str = "data/local/dev_issuer_key.pem"
    sign_in_max_failures: int = 5
    sign_in_window_minutes: int = 15
    request_access_per_hour: int = 3

    # Voice input ("Say it") is built but OFF until MDE and the Hub approve a speech service
    # (docs/OPEN_QUESTIONS.md 36). Browser speech recognition sends audio to the browser vendor.
    voice_input_enabled: bool = False

    # Q&A engine. The kill switch is OFF until Viktoriia approves live model calls.
    qa_enabled: bool = False
    llm_mode: str = "bedrock"  # "fake" = local stand-in model (never with Cognito auth)
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"  # comma separated
    aws_profile: str = ""  # local dev only (sor-dev); empty = default credential chain
    guardrail_id: str = ""  # Bedrock Guardrail (PII + denied topics); empty = not attached yet
    guardrail_version: str = "DRAFT"
    rate_limit_per_minute: int = 6
    daily_model_call_cap: int = 500  # DAILY_MODEL_CALL_CAP: Q&A turns off for the day when reached
    max_output_tokens: int = 900
    claim_check_max_tokens: int = 300
    plan_max_output_tokens: int = 3500  # a full lesson plan (BDA has about 20 sections)
    retrieval_top_k: int = 6
    min_similarity: float = 0.62  # calibrated on 116 questions (see DECISIONS.md)
    recent_years: int = 10  # studies/meta-analyses older than this are dropped unless allow-listed
    # Norms gate (OPEN_QUESTIONS 33): questions asking for a specific norm, benchmark, cut score, or
    # "how many/how much" need a retrieved passage that explicitly states a number for the target
    # grade; otherwise the engine returns no_research rather than answering from general text.
    norms_gate_enabled: bool = True

    # Natural voice for "Listen to this answer" (Amazon Polly, POST /api/speech). Audio is cached by
    # text hash; the cap counts characters actually sent to Polly (cache hits are free).
    speech_enabled: bool = True
    polly_region: str = "us-east-1"
    polly_engines: str = "generative,neural"  # tried in this order
    daily_speech_char_cap: int = (
        100_000  # DAILY_SPEECH_CHAR_CAP (generative Polly is about $30 per million characters)
    )
    speech_rate_per_minute: int = 12

    @model_validator(mode="after")
    def _database_url_from_parts(self) -> "Settings":
        if self.auth_mode == "supabase":
            project = self.supabase_url.rstrip("/")
            ref = re.fullmatch(r"https://([a-z0-9]+)\.supabase\.co", project)
            db = urlsplit(self.database_url)
            db_options = parse_qs(db.query, keep_blank_values=True)
            if not ref or not self.supabase_publishable_key.startswith("sb_publishable_"):
                raise ValueError("Configure the dedicated Supabase project and publishable key")
            project_ref = ref[1]
            pooler = (
                (db.hostname or "").endswith(".pooler.supabase.com")
                and (db.username or "").endswith(f".{project_ref}")
                and db.port == 5432
            )
            direct = db.hostname == f"db.{project_ref}.supabase.co"
            if (
                self.db_host
                or not (pooler or direct)
                or db.scheme != "postgresql"
                or db.path != "/postgres"
                or db_options.get("sslmode") != ["verify-full"]
                or db_options.keys() - {"sslmode", "sslrootcert", "connect_timeout"}
            ):
                raise ValueError("Use the matching Supabase database with sslmode=verify-full")
            if self.llm_mode != "gemini":
                raise ValueError("Showcase requires Gemini mode")
            if not re.fullmatch(r"gemini-[a-z0-9][a-z0-9.-]*", self.gemini_model):
                raise ValueError("Invalid Gemini model ID")
            if self.qa_enabled and (
                not self.showcase_ai_data_approved
                or not self.gemini_api_key
                or not 1 <= self.daily_model_call_cap <= 100
            ):
                raise ValueError(
                    "Live showcase AI requires approval, a key and a cap from 1 to 100"
                )
            self.supabase_url = project
            self.speech_enabled = False
            self.voice_input_enabled = False
        elif self.llm_mode == "gemini":
            raise ValueError("Gemini is available only in showcase mode")
        if self.db_host:
            self.database_url = (
                f"postgresql://{quote(self.db_user, safe='')}:{quote(self.db_password, safe='')}"
                f"@{self.db_host}:{self.db_port}/{self.db_name}?sslmode=require"
            )
        return self


def get_settings() -> Settings:
    return Settings()
