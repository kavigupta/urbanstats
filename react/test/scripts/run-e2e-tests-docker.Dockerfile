ARG BASE_IMAGE=urbanstats-test
FROM ${BASE_IMAGE}

WORKDIR /urbanstats

# Install node_modules at root so that it doesn't conflict with the volume that will be mounted
ENV NODE_PATH=/node_modules
# For scripts run inside the container
ENV PATH=/node_modules/.bin:$PATH
# Not corepack, since the one in Node 24 can't run pnpm 12
RUN npm install -g pnpm@12.30.1
COPY react/package.json react/pnpm-lock.yaml react/pnpm-workspace.yaml /
RUN cd / && pnpm install --frozen-lockfile

ENTRYPOINT ["/node_modules/.bin/tsx", "test/scripts/run-e2e-tests.ts"]
