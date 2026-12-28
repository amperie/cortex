FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src ./src
COPY extension ./extension
RUN chmod -R a+rX src extension && chmod a+r package*.json
USER node
FROM base AS server
COPY deploy/run-passage-index.mjs ./deploy/
COPY deploy/cortex.yaml /etc/cortex/cortex.yaml
USER root
RUN chmod a+r /etc/cortex/cortex.yaml
USER node
ENV CORTEX_LLM_CONFIG=/etc/cortex/cortex.yaml
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node","src/server.mjs"]
FROM base AS worker
ENTRYPOINT ["node","src/worker.mjs"]
CMD ["/config/worker.json"]
