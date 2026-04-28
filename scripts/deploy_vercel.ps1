# Script de ayuda para desplegar en Vercel (PowerShell)
# Usar desde la carpeta finanzas-app
# Requiere tener vercel CLI instalado y haberte logueado: `npm i -g vercel` y `vercel login`

param(
  [string]$ServiceAccountPath = "C:\path\to\firebase-service-account.json",
  [string]$ProjectName = "finanzas-app"
)

Write-Host "1) Validar que estás en la carpeta del proyecto"
pwd

Write-Host "2) Leer el JSON del service account y exportarlo como variable de entorno en Vercel"
if (-Not (Test-Path $ServiceAccountPath)) {
  Write-Host "Error: No se encontró el archivo de credenciales en $ServiceAccountPath" -ForegroundColor Red
  exit 1
}

$sa = Get-Content $ServiceAccountPath -Raw

Write-Host "Agregar variable de entorno en Vercel (producción). Te pedirá confirmación y el valor será almacenado de forma segura."
Write-Host "Comando (pegar cuando lo solicite):"
Write-Host "vercel env add FIREBASE_ADMIN_SDK_JSON production"
Write-Host "En la ventana que se abra, pega el contenido del JSON completo y confirma."

Write-Host "-- Si prefieres hacerlo desde la CLI automático, usa (no recomendado compartir el JSON en la terminal):"
Write-Host "vercel env add FIREBASE_ADMIN_SDK_JSON production <<< '$sa'"

Write-Host "3) Desplegar a producción (después de configurar la variable)"
Write-Host "Comando para desplegar (interactivo si no has hecho login):"
Write-Host "vercel --prod"

Write-Host "4) Después del deploy, revisa la URL que te devuelve Vercel y prueba WebAuthn desde tu móvil (https obligatorio)."

Write-Host "NOTAS:"
Write-Host "- No subas el JSON de service account al repo. Mantén el archivo fuera del control de versiones."
Write-Host "- Alternativa segura: en lugar de `vercel env add`, puedes crear un Secret en Vercel y referenciarlo." 

Write-Host "Script finalizado. Lee las instrucciones arriba y ejecútalas paso a paso."
