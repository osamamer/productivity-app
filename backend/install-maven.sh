#!/bin/sh
# Downloads the Maven version mvnw uses, retrying because mvnw itself gives up on the first failed
# request and one refusal from Maven Central would otherwise fail a whole CI run or image build.
cd "$(dirname "$0")" || exit 1

for delay in 5 15 30 60 0; do
    ./mvnw --version && exit 0
    [ "$delay" -eq 0 ] && break
    echo "Could not install Maven; trying again in ${delay}s" >&2
    sleep "$delay"
done
echo "Could not install Maven after 5 attempts" >&2
exit 1
