FROM node:22-alpine

WORKDIR /app
COPY server.js ./
COPY public ./public

ENV PORT=8088
EXPOSE 8088

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:8088/api/config > /dev/null || exit 1

CMD ["node", "server.js"]
