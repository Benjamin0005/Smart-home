# casa-api: servidor de privacidad (consentimientos y análisis anónimo) de la app Casa.
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=8125 \
    DB_PATH=/data/casa.db

WORKDIR /app
COPY db.mjs server.mjs ./

# Corre sin privilegios; /data es el volumen con la base de datos SQLite.
RUN mkdir -p /data && chown node:node /data
USER node

EXPOSE 8125
HEALTHCHECK --interval=60s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8125/api/health || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "server.mjs"]
