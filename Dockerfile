# Reference image for "¿Hay piso?". No dependencies to install: Node and the project files.
FROM node:24-alpine
WORKDIR /app
COPY package.json server.mjs ./
COPY servidor ./servidor
COPY app ./app
COPY data ./data
ENV PORT=8787
EXPOSE 8787
USER node
CMD ["node", "server.mjs"]
