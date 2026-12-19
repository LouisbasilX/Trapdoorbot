.PHONY: bootstrap patches native smoke
bootstrap: ; scripts/bootstrap.sh
patches:   ; scripts/apply-patches.sh
native:    ; scripts/build-native.sh
smoke:     ; scripts/smoke-test.sh
