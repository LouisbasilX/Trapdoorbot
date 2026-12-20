cd /c/Users/pc/Trapdoorbot/Trapdoorbot

# 1. Back up nested .git folders (vendor/training forks) but keep this repo's own .git
mkdir -p /c/Users/pc/trapdoor-git-backup
i=0
find . -mindepth 2 -name .git -not -path "./tools/emsdk/*" -not -path "*/node_modules/*" | while read g; do
  i=$((i+1)); mv "$g" "/c/Users/pc/trapdoor-git-backup/git-$i-$(basename "$(dirname "$g")")"
done

# 2. .gitignore (paths relative to the inner folder)
cat > .gitignore <<'EOF'
tools/emsdk/
**/node_modules/
web/.next/
**/build/
**/__pycache__/
*.pyc
*.pyd
*.o
*.a
*.obj
*.exe
*.log
.env*
training/runs/
EOF

# 3. Point at your GitHub repo
git remote -v
git remote add origin https://github.com/LouisbasilX/Trapdoorbot.git 2>/dev/null || git remote set-url origin https://github.com/LouisbasilX/Trapdoorbot.git

# 4. Stage and sanity check
git add -A
git status --short | head -40
git ls-files | wc -l