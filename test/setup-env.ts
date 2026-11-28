process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/perfume_test';
process.env.JWT_SECRET = 'test-access-secret-at-least-32-characters';
process.env.JWT_ACCESS_MINUTES = '15';
process.env.JWT_REFRESH_DAYS = '30';
