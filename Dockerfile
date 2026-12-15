# The front end of every application, served by its stack (backend deploy/compose.front.yml,
# note 0080): built once, it asks its own server for the name and logo it shows.
#
#   docker build -t <registry/name:tag> .

FROM node:24.24.0-alpine3.24 AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24 AS production
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/alco-frontend/browser /usr/share/nginx/html
EXPOSE 8080
