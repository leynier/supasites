# SupaSites: demo de tres minutos

La historia: **un agente publica, una persona comenta sobre una frase y el agente entrega la corrección en el mismo enlace**. A maneja el agente; B maneja el producto y narra la experiencia de revisión. Usar [producción](https://supasites.vercel.app), no cambiar de entorno durante la presentación.

## Preparación antes de subir al escenario

1. A conecta SupaSites en Claude Code o ChatGPT desde [/connect](https://supasites.vercel.app/connect), completa OAuth y ejecuta `whoami`. No gastar tiempo de escenario registrando un conector nuevo.
2. B abre el dashboard en una sesión del propietario —la misma cuenta que usa el agente— y otra ventana con una cuenta GitHub de revisor. El revisor comenta; la sesión del propietario muestra la campana. Mantener ambas abiertas para demostrar Presence.
3. Dejar listas las pestañas: agente, visor, dashboard y [/explore](https://supasites.vercel.app/explore). Preparar un viewport de teléfono para el último tramo. Confirmar que Explore tiene al menos una página pública de demo.
4. Ensayar los dos prompts de abajo. Crear también una página de respaldo con v1, v2 y un hilo ya resuelto; guardar su enlace a mano. Evitar contenido privado o datos reales de clientes.
5. Guardar una grabación local de 30–45 segundos del ciclo completo y capturas de v1, comentario y v2. Verificar que se reproducen sin red. Estos archivos se preparan en el ensayo; este repositorio no los incluye.
6. El orquestador ejecuta build/lint y las pruebas de `scripts/e2e-mcp.ts` y `scripts/e2e-live.ts` contra local y producción después del despliegue. Revisar el visor estrecho, la campana y el QR; limpiar las páginas de prueba. No revocar el conector de presentación durante la demo.

## Minuto a minuto

| Tiempo | Quién y pantalla | Acción y frase |
| --- | --- | --- |
| 0:00–0:15 | B · landing / Connect | «El agente ya sabe escribir. SupaSites le da un enlace y un lugar donde recibir comentarios sobre su trabajo». Mostrar la URL MCP y pasar al agente. |
| 0:15–0:45 | A · Claude Code o ChatGPT | Pegar el prompt de publicación. «Publica HTML o Markdown con una herramienta; Supabase guarda el contenido y controla el acceso». Abrir el enlace devuelto. Si aparece la tarjeta MCP Apps, señalarla sin depender de su iframe. |
| 0:45–1:20 | B · visor, sesión de revisor | Seleccionar `La entrada cuesta 50 dólares.`, escribir `Cambia el precio a 25 dólares y aclara que incluye un taller.` y enviar. Mostrar la cita y su resaltado. Pasar brevemente a la sesión del propietario: toast, contador de la campana y enlace al comentario. «El feedback llega con la frase exacta, no con una captura sin contexto». |
| 1:20–2:05 | A · agente; B · visor propietario | A pega el prompt de corrección con el slug real. B deja el visor en **Latest**. Mostrar el cambio sin recargar manualmente, el aviso de nueva versión, la respuesta con badge **Agent** y el hilo en **Resolved**. «El enlace sigue siendo el mismo; la discusión conserva su contexto». |
| 2:05–2:30 | B · selector de versiones y Share | Abrir v1 para mostrar el precio anterior, volver a Latest y abrir Share: enlace, visibilidad y QR. No restaurar en vivo salvo que sobre tiempo; explicar que una restauración crea otra versión. |
| 2:30–2:50 | B · móvil / Explore | Mostrar comentarios en la hoja inferior con el documento visible; abrir Explore y alternar Newest / Most viewed. «Lo público se descubre; lo no listado se comparte por enlace; lo privado queda para su dueño». |
| 2:50–3:00 | B · dashboard | Mostrar páginas, búsqueda y Connected apps. «GitHub y OAuth para identidad; Postgres y RLS para acceso; Storage para versiones; Realtime para revisar juntos». Cerrar con el enlace de SupaSites. |

Si publicar o corregir supera 20 segundos, usar el respaldo y continuar con el reloj. La meta es enseñar el ciclo de revisión; no esperar en silencio al modelo.

## Prompt 1: publicar

Pegar en Claude Code o ChatGPT con el conector SupaSites ya autenticado:

```text
Usa SupaSites para publicar una página pública de demo titulada
"Builder Day: taller de agentes". Quiero que aparezca en Explore.
Llama a publish_page con format "markdown", visibility "public"
y exactamente este contenido:

# Taller de agentes

Construye, comparte y mejora una idea con tu agente.

La entrada cuesta 50 dólares.

## Agenda
- Publicar una idea
- Recibir comentarios
- Mejorar la siguiente versión

Devuélveme el enlace y el slug. No crees más de una página.
```

## Prompt 2: cerrar el ciclo

Reemplazar `SLUG_DE_LA_DEMO` por el slug del primer resultado antes de pegar:

```text
En SupaSites, revisa list_open_feedback para el slug SLUG_DE_LA_DEMO.
Actúa únicamente sobre la solicitud de demo de cambiar el precio
a 25 dólares y aclarar que incluye un taller.
Conserva el resto del contenido del prompt anterior y el título.
Publica la corrección con publish_page usando ese mismo slug,
sin crear otra página ni cambiar su visibilidad.
Después responde en el hilo con reply_to_comment explicando el cambio
y resuélvelo con resolve_comment. Devuélveme el mismo enlace y la versión.
```

## Respaldo si algo falla

| Falla observada | Qué hace B | Qué dice |
| --- | --- | --- |
| El modelo tarda o OAuth pide reconectar | Abrir la página de respaldo preparada y recorrer v1, v2 y el hilo. | «Esta es la ejecución que ensayamos; muestro el mismo flujo guardado para respetar el tiempo». |
| La tarjeta del chat no muestra el iframe | Abrir el enlace de la tarjeta en el navegador. | «La tarjeta conserva el enlace aunque el host no permita la vista embebida». |
| La página se actualizó pero Realtime no llega | Con red disponible, recargar una vez y mostrar versión/hilo. | «El cambio quedó guardado; esta conexión no está entregando el aviso en vivo». |
| No hay red o Supabase no responde | Reproducir la grabación local y las capturas preparadas. No presentar la reproducción como interacción en vivo. | «La red no está disponible. Esta es la grabación del ensayo del ciclo completo». |

`bun run dev` sigue usando el Supabase hospedado: localhost **no** es un modo sin conexión. El QR necesita red. No intentar reinstalar clientes, crear nuevos registros OAuth o desplegar en el escenario. Las funciones opcionales de wave 4 quedan fuera de este guion.

## Recorrido de B en una línea

Connect → visor del revisor → selección y comentario → campana del propietario → actualización y respuesta del agente → v1 / Latest → Share y QR → móvil → Explore → dashboard.
