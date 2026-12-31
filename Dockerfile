# ---------- Build stage ----------
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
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
