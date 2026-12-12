// Every visible string, English and Spanish. Question and option text comes from rules.js instead.
const KEY = "fas-lang";
let lang = "en";

const S = {
  en: {
    viewDocument: "View document", close: "Close", preview: "Preview", back: "Back", next: "Next", finish: "Finish and sign",
    langLabel: "Language", loading: "Loading...", retry: "Try again", refresh: "Refresh",
    stepOf: (n, m) => `STEP ${n} OF ${m}`, answered: (a, b) => `${a} OF ${b} ANSWERED`,
    signTitle: "Your signature", signHelp: "Draw it with your finger, or type it. We use it on every spot that needs it.",
    signature: "Signature", initials: "Initials", draw: "Draw", typeIt: "Type it", clear: "Clear", drawHere: "Sign here", drawInitials: "Initials here",
    typedPlaceholder: "Type your name", signMissing: "Please add your signature.", initialsMissing: "Please add your initials.",
    questionsTitle: "Questions", required: "Required", showWhere: "Show me where", choose: "Choose...",
    checked: "Yes, checked", unchecked: "Not checked", takePhoto: "Take photo", choosePhoto: "Choose photo", removePhoto: "Remove photo",
    photoCount: (n, m) => `${n} of ${m} added`,
    err_required: "This is required.", err_phone: "Enter a 10 digit phone number, like (713) 555-1234.",
    err_email: "Enter a valid email, like name@example.com.", err_zip: "Enter a 5 digit ZIP code, like 77002.",
    err_ssn: "Enter the 9 digit Social Security number, like 123-45-6789.", err_ein: "Enter the 9 digit EIN, like 12-3456789.",
    err_date: "Enter a valid date.", err_number: "Enter a number.", err_dollar: "Enter an amount, like 1250.00.",
    err_choice: "Please choose one of the options.", err_photo_big: "That photo is over 25 MB. Please pick a smaller one.",
    reviewTitle: "Check where you sign", reviewHelp: (n) => `Your signature and initials go in ${n === 1 ? "this spot" : `these ${n} spots`}.`,
    page: (n, m) => m ? `Page ${n} of ${m}` : `Page ${n}`, pageShort: (n) => `Page ${n}`, showMe: "Show me",
    yourAnswers: "Your answers", edit: "Edit", noAnswer: "(blank)", photos: (n) => `${n} photo${n === 1 ? "" : "s"}`,
    agree: "I agree to use electronic records and signatures for this document. My drawn or typed signature counts as my handwritten signature.",
    agreeNeeded: "Please check the box to continue.", consentMore: "Read the full consent",
    consentFull: [
      "You agree to sign this document electronically and to get it, and your signed copy, electronically instead of on paper.",
      "You can ask the person who sent this link for a paper copy at no cost.",
      "Before you finish, you can stop and contact that person instead of signing here. Once you finish and sign, this document is complete.",
      "To sign, you need this phone or computer, an internet connection, and a way to open PDF files. After everyone signs, you can download your copy from this same link for 30 days. Save it if you want to keep it.",
      "We record when you open and sign this document, your internet address and your device type, and add them to a certificate on the last page of the signed copy.",
    ],
    chooseFile: "Choose file", removeFile: "Remove file", fileTypes: "PDF or photo, up to 25 MB each.",
    files: (n) => `${n} file${n === 1 ? "" : "s"}`, err_file_big: "That file is over 25 MB. Please pick a smaller one.",
    err_file_type: "Please pick a PDF or a photo.",
    attached: (list) => `Attached: ${list}`, pageLower: (n) => `page ${n}`,
    unreadable: (name) => `${name} couldn't be added here (it may be password protected).`,
    uploadingFile: (a, b) => `Uploading file ${a} of ${b}...`,
    waitingOn: (name) => `Waiting on ${name}`, zoomIn: "Zoom in", zoomOut: "Zoom out", buildFailed: "We could not show the document. Please try again.",
    sending: "Sending...", uploading: (a, b) => `Uploading photo ${a} of ${b}...`, signing: "Signing...",
    netError: "No connection. Check your internet and try again.", serverError: "Something went wrong. Please try again.",
    previewOnly: "Preview only. Nothing was sent.", ok: "OK", cancel: "Cancel",
    done_title: "Thanks, you're done", done_body: "We'll text you when everyone has signed.",
    waiting_title: "You already signed", waiting_body: (names) => names ? `Waiting on ${names}.` : "Waiting on the other signer.",
    canceled_title: "This request was canceled", canceled_body: "Please contact the person who sent it to you.",
    expired_title: "This link has expired", expired_body: "Please ask the person who sent it for a new one.",
    not_found_title: "We can't find this page", not_found_body: "Check that you opened the whole link from your text message.",
    copy_title: "Your signed copy", copy_body: "Everyone has signed.", download: "Download PDF",
    copy_until: (d) => `Download within 30 days. Available until ${d}.`,
    copy_pending_title: "Your copy is being prepared", copy_pending_body: "This takes a few seconds. This page updates by itself.",
    copy_expired_title: "This copy is no longer available", copy_expired_body: "Copies are kept for 30 days. Please contact the person who sent it to you.",
    error_title: "Can't connect", error_body: "Check your internet connection and try again.",
    p_eyebrow: "BEFORE YOU START", p_title: "Tell us who you are", p_help: "We fill this in on the form for you.",
    p_first: "First name", p_last: "Last name", p_cell: "Cell phone", p_email: "Email",
    p_middle: "Middle name", p_noMiddle: "I don't have a middle name", p_address1: "Street address", p_address2: "Apt, suite or unit",
    p_zip: "ZIP code", p_city: "City", p_state: "State", p_name: "Name", p_address: "Address", optional: "(optional)",
    pe_name: "Use letters only (spaces, - and ' are OK).", pe_middle: "Type your middle name, or check the box.",
    pe_long: "This is too long.", pe_state: "Choose a state.", pe_zip: "Enter a 5 digit ZIP code, like 77036.", pe_server: "Please check this.",
    p_setupTitle: "Set up your profile", p_setupHelp: "You only do this once. We fill it in on this form and your future forms.",
    p_editTitle: "Edit my profile", p_editHelp: "Changes are saved when you finish this form.",
    signHelpSave: "Draw it with your finger, or type it. We save it to your profile and use it on every spot that needs it.",
    changeSignature: "Change my signature", yourInfo: "Your info",
    start: "Start", starting: "Starting...", continue: "Continue", viewCopy: "View my copy",
    resume_open: "You have an unfinished form on this phone.", resume_done: "You already filled out this form on this phone.",
    too_many: "Too many tries from this connection. Please try again in an hour.",
    closed_title: "This form is closed", closed_body: "It isn't taking new answers. Please contact the person who shared it.",
  },
  es: {
    viewDocument: "Ver documento", close: "Cerrar", preview: "Vista previa", back: "Atrás", next: "Siguiente", finish: "Terminar y firmar",
    langLabel: "Idioma", loading: "Cargando...", retry: "Intentar de nuevo", refresh: "Actualizar",
    stepOf: (n, m) => `PASO ${n} DE ${m}`, answered: (a, b) => `${a} DE ${b} RESPONDIDAS`,
    signTitle: "Su firma", signHelp: "Dibújela con el dedo o escríbala. La usamos en cada lugar que la necesite.",
    signature: "Firma", initials: "Iniciales", draw: "Dibujar", typeIt: "Escribir", clear: "Borrar", drawHere: "Firme aquí", drawInitials: "Iniciales aquí",
    typedPlaceholder: "Escriba su nombre", signMissing: "Por favor agregue su firma.", initialsMissing: "Por favor agregue sus iniciales.",
    questionsTitle: "Preguntas", required: "Obligatorio", showWhere: "Mostrar dónde", choose: "Elegir...",
    checked: "Sí, marcado", unchecked: "Sin marcar", takePhoto: "Tomar foto", choosePhoto: "Elegir foto", removePhoto: "Quitar foto",
    photoCount: (n, m) => `${n} de ${m} agregadas`,
    err_required: "Esto es obligatorio.", err_phone: "Escriba un teléfono de 10 dígitos, como (713) 555-1234.",
    err_email: "Escriba un correo válido, como nombre@ejemplo.com.", err_zip: "Escriba un código postal de 5 dígitos, como 77002.",
    err_ssn: "Escriba el número de Seguro Social de 9 dígitos, como 123-45-6789.", err_ein: "Escriba el EIN de 9 dígitos, como 12-3456789.",
    err_date: "Escriba una fecha válida.", err_number: "Escriba un número.", err_dollar: "Escriba un monto, como 1250.00.",
    err_choice: "Por favor elija una de las opciones.", err_photo_big: "Esa foto pesa más de 25 MB. Elija una más pequeña.",
    reviewTitle: "Revise dónde firma", reviewHelp: (n) => `Su firma y sus iniciales van en ${n === 1 ? "este lugar" : `estos ${n} lugares`}.`,
    page: (n, m) => m ? `Página ${n} de ${m}` : `Página ${n}`, pageShort: (n) => `Página ${n}`, showMe: "Mostrar",
    yourAnswers: "Sus respuestas", edit: "Editar", noAnswer: "(en blanco)", photos: (n) => `${n} foto${n === 1 ? "" : "s"}`,
    agree: "Acepto usar documentos y firmas electrónicas para este documento. Mi firma dibujada o escrita vale como mi firma a mano.",
    agreeNeeded: "Por favor marque la casilla para continuar.", consentMore: "Leer el consentimiento completo",
    consentFull: [
      "Usted acepta firmar este documento electrónicamente y recibirlo, junto con su copia firmada, en forma electrónica en lugar de papel.",
      "Puede pedir una copia en papel sin costo a la persona que le envió este enlace.",
      "Antes de terminar, puede detenerse y comunicarse con esa persona en lugar de firmar aquí. Al terminar y firmar, este documento queda completo.",
      "Para firmar necesita este teléfono o computadora, conexión a internet y una forma de abrir archivos PDF. Cuando todos firmen, puede descargar su copia desde este mismo enlace durante 30 días. Guárdela si la quiere conservar.",
      "Registramos cuándo abre y firma este documento, su dirección de internet y el tipo de dispositivo, y los agregamos a un certificado en la última página de la copia firmada.",
    ],
    chooseFile: "Elegir archivo", removeFile: "Quitar archivo", fileTypes: "PDF o foto, hasta 25 MB cada uno.",
    files: (n) => `${n} archivo${n === 1 ? "" : "s"}`, err_file_big: "Ese archivo pesa más de 25 MB. Elija uno más pequeño.",
    err_file_type: "Elija un PDF o una foto.",
    attached: (list) => `Adjunto: ${list}`, pageLower: (n) => `página ${n}`,
    unreadable: (name) => `No se pudo agregar ${name} aquí (puede tener contraseña).`,
    uploadingFile: (a, b) => `Subiendo archivo ${a} de ${b}...`,
    waitingOn: (name) => `Esperando a ${name}`, zoomIn: "Acercar", zoomOut: "Alejar", buildFailed: "No pudimos mostrar el documento. Intente de nuevo.",
    sending: "Enviando...", uploading: (a, b) => `Subiendo foto ${a} de ${b}...`, signing: "Firmando...",
    netError: "Sin conexión. Revise su internet e intente de nuevo.", serverError: "Algo salió mal. Intente de nuevo.",
    previewOnly: "Solo vista previa. No se envió nada.", ok: "Aceptar", cancel: "Cancelar",
    done_title: "Gracias, ya terminó", done_body: "Le enviaremos un mensaje de texto cuando todos hayan firmado.",
    waiting_title: "Usted ya firmó", waiting_body: (names) => names ? `Esperando a ${names}.` : "Esperando al otro firmante.",
    canceled_title: "Esta solicitud fue cancelada", canceled_body: "Comuníquese con la persona que se la envió.",
    expired_title: "Este enlace venció", expired_body: "Pida un enlace nuevo a la persona que se lo envió.",
    not_found_title: "No encontramos esta página", not_found_body: "Verifique que abrió el enlace completo de su mensaje de texto.",
    copy_title: "Su copia firmada", copy_body: "Todos han firmado.", download: "Descargar PDF",
    copy_until: (d) => `Descárguela dentro de 30 días. Disponible hasta el ${d}.`,
    copy_pending_title: "Su copia se está preparando", copy_pending_body: "Esto toma unos segundos. Esta página se actualiza sola.",
    copy_expired_title: "Esta copia ya no está disponible", copy_expired_body: "Las copias se guardan 30 días. Comuníquese con la persona que se la envió.",
    error_title: "No hay conexión", error_body: "Revise su conexión a internet e intente de nuevo.",
    p_eyebrow: "ANTES DE EMPEZAR", p_title: "Díganos quién es", p_help: "Lo ponemos en el formulario por usted.",
    p_first: "Nombre", p_last: "Apellido", p_cell: "Teléfono celular", p_email: "Correo electrónico",
    p_middle: "Segundo nombre", p_noMiddle: "No tengo segundo nombre", p_address1: "Dirección", p_address2: "Apartamento, suite o unidad",
    p_zip: "Código postal (ZIP)", p_city: "Ciudad", p_state: "Estado", p_name: "Nombre", p_address: "Dirección", optional: "(opcional)",
    pe_name: "Use solo letras (se permiten espacios, - y ').", pe_middle: "Escriba su segundo nombre o marque la casilla.",
    pe_long: "Es demasiado largo.", pe_state: "Elija un estado.", pe_zip: "Escriba un código postal de 5 dígitos, como 77036.", pe_server: "Revise este dato.",
    p_setupTitle: "Configure su perfil", p_setupHelp: "Solo lo hace una vez. Lo ponemos en este formulario y en los próximos.",
    p_editTitle: "Editar mi perfil", p_editHelp: "Los cambios se guardan cuando termine este formulario.",
    signHelpSave: "Dibújela con el dedo o escríbala. La guardamos en su perfil y la usamos en cada lugar que la necesite.",
    changeSignature: "Cambiar mi firma", yourInfo: "Sus datos",
    start: "Empezar", starting: "Empezando...", continue: "Continuar", viewCopy: "Ver mi copia",
    resume_open: "Tiene un formulario sin terminar en este teléfono.", resume_done: "Ya llenó este formulario en este teléfono.",
    too_many: "Demasiados intentos desde esta conexión. Intente de nuevo en una hora.",
    closed_title: "Este formulario está cerrado", closed_body: "Ya no recibe respuestas nuevas. Comuníquese con la persona que lo compartió.",
  },
};

export function initLang() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* private mode: ignore */ }
  lang = saved === "en" || saved === "es" ? saved : (navigator.language || "").toLowerCase().startsWith("es") ? "es" : "en";
  document.documentElement.lang = lang;
}
export function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
}
export const getLang = () => lang;

/** t("next") or t("stepOf", 2, 3) */
export function t(key, ...args) {
  const v = S[lang][key] ?? S.en[key] ?? key;
  return typeof v === "function" ? v(...args) : v;
}
