process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.PORT = '0';
process.env.REDIS_URL = 'redis://127.0.0.1:6379';
process.env.CORS_ORIGIN = 'http://localhost:5173';
// Pin everything a developer's .env could otherwise change (dotenv never overrides).
process.env.AI_PROVIDER = 'mock';
process.env.VECTOR_STORE = 'sqlite';
process.env.QUEUE_DRIVER = 'memory';
process.env.GITHUB_API_BASE = 'https://api.github.com';
process.env.GITHUB_TOKEN = 'test-token';
process.env.GITHUB_WEBHOOK_SECRET = 'test-secret';
process.env.OPENAI_API_KEY = 'test-key';
process.env.OPENAI_CHAT_MODEL = 'gpt-4o-mini';
process.env.OPENAI_CHAT_MODEL_LARGE = 'gpt-4o';
process.env.OPENAI_EMBED_MODEL = 'text-embedding-3-small';
process.env.PINECONE_API_KEY = '';
process.env.PUBLIC_URL = '';
