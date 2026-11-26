// Settings for every test file. Tests never touch your real database.
const url = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:54329/jobportal_test";
process.env.DATABASE_URL = url;
process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = "test-secret-that-is-long-enough-0123456789";
process.env.UPLOAD_DIR = ".uploads-test";
module.exports = { url };
