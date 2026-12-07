FROM node:20-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

RUN npm run build

ENV NODE_ENV=production
ENV DEMO_READ_ONLY=true
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
