FROM node:20-alpine
LABEL org.opencontainers.image.source="https://github.com/blureshot/sms-segment-e164-calc" \
      org.opencontainers.image.description="SMS segment counter (GSM-7 / UCS-2), E.164 phone number checker and OTP template lint. Offline CLI." \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json LICENSE NOTICE ./
COPY bin ./bin
COPY src ./src
USER node
ENTRYPOINT ["node", "/app/bin/sms-calc.js"]
CMD ["--help"]
