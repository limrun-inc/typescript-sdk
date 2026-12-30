#!/bin/zsh
# Starts an example app. Usage: Scripts/new-example.sh <Name>
set -e
cd "${0:A:h:h}"
[[ $1 =~ '^[A-Z][A-Za-z0-9]+$' ]] || { echo "Usage: Scripts/new-example.sh <Name>, such as Recipes"; exit 2 }
[[ ! -e Examples/$1 ]] || { echo "Examples/$1 exists already."; exit 1 }
mkdir -p Examples/$1/$1 Examples/$1/Scenarios
cat > Examples/$1/$1/$1App.swift <<S
import SwiftUI

@main
struct $1App: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    var body: some View { Text("$1") }
}

#Preview { ContentView() }
S
printf 'see "%s"\nsnapshot start\n' $1 > Examples/$1/Scenarios/start.scenario
echo "Made Examples/$1. Next: write it, then run Scripts/record-ios.sh $1 and Scripts/accept.sh $1"
