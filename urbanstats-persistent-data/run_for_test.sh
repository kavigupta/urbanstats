#!/bin/bash
# Each port gets its own venv, so runs in one checkout don't rebuild each other's.

cd $(dirname $0)
venv=test-venvs/${1:?usage: run_for_test.sh <port>}
rm -rf $venv
virtualenv -p python3 $venv
source $venv/bin/activate
pip3 install -r requirements.txt
exec uvicorn --host 0.0.0.0 --port $1 urbanstats_persistent_data.main:app
