# ---------- Build stage ----------
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# The postinstall step unpacks the bank's IIT signing library when vendor/iit has one.
COPY scripts/ scripts/
COPY vendor/ vendor/
RUN npm ci
COPY . .
RUN npm run build && node scripts/sign-proxy-hosts.mjs /tmp/sign-proxy-hosts.conf

# ---------- Runtime stage ----------
FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
COPY --from=build /app/dist /usr/share/nginx/html
COPY --from=build /tmp/sign-proxy-hosts.conf /etc/nginx/sign-proxy-hosts.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
USER 101:101
EXPOSE 8080
