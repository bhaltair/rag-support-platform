module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  moduleNameMapper: {
    "^@prisma/client$": "<rootDir>/src/prisma/prisma-client.mock.ts",
    "^@rag-support/rag$": "<rootDir>/../../packages/rag/src/index.ts",
    "^@rag-support/shared$": "<rootDir>/../../packages/shared/src/index.ts"
  }
};
