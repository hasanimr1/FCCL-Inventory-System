FROM node:22-alpine AS build
WORKDIR /app

# Install frontend dependencies
COPY frontend/package*.json ./frontend/
WORKDIR /app/frontend
RUN npm ci

# Copy frontend source and shared mock-backend types/data referenced by apiService.ts
COPY frontend/ /app/frontend/
COPY mock-backend/ /app/mock-backend/

RUN npm run build

FROM nginx:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
