FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package*.json ./
RUN --mount=type=secret,id=ca_bundle if [ -f /run/secrets/ca_bundle ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca_bundle; fi; npm ci --omit=dev --no-audit --no-fund && mkdir data && chown node:node data
COPY --chown=node:node *.js index.html *.css *.svg owner.jpg ./
COPY --chown=node:node fonts ./fonts
COPY --chown=node:node migrations ./migrations
USER node
CMD ["node", "server.js"]
