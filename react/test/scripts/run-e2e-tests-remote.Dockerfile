ARG BASE_IMAGE=urbanstats-run-e2e-tests-docker
FROM ${BASE_IMAGE}

# Least often changed first, so that an edit only uploads react
COPY stored_quizzes/quiz_sampling_info /urbanstats/stored_quizzes/quiz_sampling_info
COPY reference_test_snapshots /urbanstats/reference_test_snapshots
COPY urbanstats-persistent-data /urbanstats/urbanstats-persistent-data
COPY react /urbanstats/react
