# Koyeb ke buildpack builder ki jagah seedha Docker se build (step112)
FROM public.ecr.aws/docker/library/node:24-slim
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev
COPY client client
COPY server server
COPY package.json package.json
EXPOSE 8000
CMD ["node", "server/server.js"]
