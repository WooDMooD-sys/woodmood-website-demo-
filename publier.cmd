@echo off
rem Double-clic : chiffre le nouveau site (Telechargements\woodmood-site\source) avec mot-de-passe.txt et le publie sur GitHub Pages.
rem (L'ancienne version, site\, se construit avec : node build.mjs)
chcp 65001 >nul
cd /d "%~dp0"
echo Chiffrement du site...
node build-nouveau-site.mjs || goto erreur
git add -A
git commit -q -m "Mise a jour de la demo" || goto erreur
echo Envoi sur GitHub...
git push -q || goto erreur
echo.
echo Publie. En ligne dans 1 a 2 minutes (Ctrl+F5 si l'ancienne version s'affiche) :
echo https://woodmood-sys.github.io/woodmood-website-demo-/
echo.
pause
exit /b 0
:erreur
echo.
echo Probleme : la publication n'est pas allee au bout (voir le message ci-dessus).
pause
exit /b 1
