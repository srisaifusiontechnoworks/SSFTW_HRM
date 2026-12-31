FROM node:24-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig*.json nest-cli.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src

# Generate Prisma Client (uses placeholder URL only at build time)
RUN DATABASE_URL="postgresql://postgres:postgres@localhost:5432/hrm_db" npx prisma generate

EXPOSE 3000

CMD ["npm", "run", "start:dev"]
