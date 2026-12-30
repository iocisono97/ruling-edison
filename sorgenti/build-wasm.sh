#!/bin/bash
# Compila il motore per il browser. Serve Emscripten 3.1.6; uso: ./build-wasm.sh CARTELLA_DI_USCITA
set -e
O="$1"; mkdir -p "$O/obj"
for f in lua/src/{lapi,lauxlib,lbaselib,lcode,lctype,ldebug,ldo,ldump,lfunc,lgc,liolib,llex,lmathlib,lmem,lobject,lopcodes,lparser,lstate,lstring,lstrlib,ltable,ltablib,ltm,lundump,lvm,lzio}.c; do
  b=$(basename $f .c); cat lua/luaconf-customize.h $f > "$O/obj/$b.cpp"
  em++ -x c++ -std=c++17 -O2 -fexceptions -w -Ilua/src -c "$O/obj/$b.cpp" -o "$O/obj/$b.o" &
done; wait
for f in card duel effect field interpreter libcard libdebug libduel libeffect libgroup ocgapi operations playerop processor processor_visit scriptlib; do
  em++ -std=c++17 -O2 -fexceptions -fno-rtti -Ilua/src -I. -c $f.cpp -o "$O/obj/$f.o" &
done; wait
em++ -O2 -fexceptions "$O"/obj/*.o -o "$O/ocgcore.mjs" -s ENVIRONMENT=web,worker -s MODULARIZE=1 -s EXPORT_ES6=1 -s ALLOW_MEMORY_GROWTH=1 -s ALLOW_TABLE_GROWTH=1 \
  -s EXPORTED_FUNCTIONS=_malloc,_free,_OCG_CreateDuel,_OCG_DestroyDuel,_OCG_DuelNewCard,_OCG_StartDuel,_OCG_DuelProcess,_OCG_DuelGetMessage,_OCG_DuelSetResponse,_OCG_LoadScript,_OCG_DuelQueryCount,_OCG_DuelQuery,_OCG_DuelQueryLocation,_OCG_DuelQueryField,_OCG_GetVersion \
  -s EXPORTED_RUNTIME_METHODS=UTF8ToString,addFunction,removeFunction
