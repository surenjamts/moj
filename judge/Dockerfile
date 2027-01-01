ARG BASE=toolchain
FROM debian:bookworm-slim AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends g++ python3 \
    && rm -rf /var/lib/apt/lists/*

FROM ${BASE}
COPY runner.py /runner.py
WORKDIR /work
USER 10001:10001
ENV TMPDIR=/work
ENTRYPOINT ["python3","-IB","/runner.py"]
