FROM alpine:3.20

ARG PB_VERSION=0.40.6
ARG TARGETARCH=amd64

RUN apk add --no-cache ca-certificates unzip wget python3 \
    && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" -O /tmp/pb.zip \
    && unzip -q /tmp/pb.zip -d /usr/local/bin \
    && rm -f /tmp/pb.zip \
    && chmod +x /usr/local/bin/pocketbase

WORKDIR /pb
COPY contracts/pb_schema.json /pb/pb_schema.json
COPY server/pb_hooks /pb/pb_hooks

EXPOSE 8090

CMD ["/bin/sh", "-c", "pocketbase superuser upsert \"${PB_ADMIN_EMAIL}\" \"${PB_ADMIN_PASSWORD}\" --dir=/pb/pb_data && exec pocketbase serve --http=0.0.0.0:8090 --dir=/pb/pb_data --hooksDir=/pb/pb_hooks --hooksWatch=false"]
