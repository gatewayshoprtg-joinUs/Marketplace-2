# Stage 1: Build static Go binary
FROM golang:1.23-alpine AS builder

WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata

COPY go.mod ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o /pasar-lokal-api ./cmd/api

# Stage 2: Minimal non-root runtime
FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -g '' appuser

WORKDIR /app
COPY --from=builder /pasar-lokal-api /app/pasar-lokal-api

USER appuser
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["/app/pasar-lokal-api"]
