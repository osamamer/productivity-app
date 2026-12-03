#!/bin/sh
# Installs the Maven version mvnw uses. Maven Central sometimes refuses a CI runner for minutes at a
# time, and mvnw gives up on its first failed request, so this falls back to Google's mirror of
# Central and puts the same distribution where mvnw looks for it.
cd "$(dirname "$0")" || exit 1

# apache-maven-3.8.7-bin.tar.gz. Update it together with distributionUrl in maven-wrapper.properties.
TAR_SHA256=628b49352130d1d25d5519b1c724f0efe58b86bad55f37a694ca8f73f11e3604
CENTRAL=https://repo.maven.apache.org/maven2
MIRROR=${MAVEN_MIRROR:-https://maven-central.storage-download.googleapis.com/maven2}

install_from_mirror() (
    set -e
    url=$(sed -n 's/^distributionUrl=//p' .mvn/wrapper/maven-wrapper.properties | tr -d '[:space:]')
    name=$(basename "$url" -bin.zip)
    # mvnw names the folder after a hash of the URL; its own function keeps the two in step.
    eval "$(sed -n '/^hash_string() {/,/^}/p' mvnw)"
    home="${MAVEN_USER_HOME:-$HOME/.m2}/wrapper/dists/$name/$(hash_string "$url")"
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    archive="$MIRROR${url#"$CENTRAL"}"
    wget -q "${archive%.zip}.tar.gz" -O "$work/maven.tar.gz"
    echo "$TAR_SHA256  $work/maven.tar.gz" | sha256sum -c - >/dev/null
    tar xzf "$work/maven.tar.gz" -C "$work"
    mkdir -p "$(dirname "$home")"
    mv "$work/$name" "$home"
)

for delay in 5 15 30 0; do
    ./mvnw --version && exit 0
    echo "Maven Central refused the download; trying the mirror" >&2
    # Not in an `if` or `||`: that would turn off `set -e` inside the function.
    install_from_mirror
    [ $? -eq 0 ] && ./mvnw --version && exit 0
    [ "$delay" -eq 0 ] && break
    echo "Could not install Maven; trying again in ${delay}s" >&2
    sleep "$delay"
done
echo "Could not install Maven" >&2
exit 1
