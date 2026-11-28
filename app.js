"use strict";

const $ = (id) => document.getElementById(id);
const defaultColor = "#183e35";
const state = {
  mode: "url",
  style: "dots",
  color: defaultColor,
  logo: "",
  logoWidth: 1,
  logoHeight: 1,
  valid: false,
  svg: "",
  busy: false,
};
let logoRequest = 0;
let renderTimer;
let toastTimer;

qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
document.querySelectorAll(".pattern").forEach((pattern) => {
  for (let index = 0; index < 9; index += 1)
    pattern.append(document.createElement("i"));
});

function showToast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, 4200);
}

function currentContent() {
  const raw = (
    state.mode === "url" ? $("url-input").value : $("text-input").value
  ).trim();
  if (!raw)
    throw new Error(
      state.mode === "url"
        ? "Nhập đường dẫn website để tạo mã QR."
        : "Nhập văn bản để tạo mã QR.",
    );
  let value = raw;
  if (state.mode === "url") {
    if (!/^[a-z][a-z\d+.-]*:/i.test(value)) value = "https://" + value;
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new Error(
        "Đường dẫn chưa hợp lệ. Hãy kiểm tra lại địa chỉ website.",
      );
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      /\s/.test(raw)
    )
      throw new Error(
        "Nhập địa chỉ website bắt đầu bằng http:// hoặc https://.",
      );
    value = url.href;
  }
  if (new TextEncoder().encode(value).length > 1200)
    throw new Error(
      "Nội dung quá dài. Hãy giữ nội dung trong 1.200 byte UTF-8 để mã dễ quét.",
    );
  return value;
}

function colorContrast(hex) {
  const channels = hex
    .slice(1)
    .match(/../g)
    .map((part) => {
      const value = parseInt(part, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
  const luminance =
    channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return 1.05 / (luminance + 0.05);
}

function buildSvg(value) {
  const code = qrcode(0, "H");
  code.addData(value, "Byte");
  code.make();
  const count = code.getModuleCount();
  const margin = 4;
  const dimension = count + margin * 2;
  const finderOrigins = [
    [0, 0],
    [count - 7, 0],
    [0, count - 7],
  ];
  const paths = [];
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (
        !code.isDark(row, col) ||
        finderOrigins.some(
          ([x, y]) => col >= x && col < x + 7 && row >= y && row < y + 7,
        )
      )
        continue;
      const x = col + margin;
      const y = row + margin;
      if (state.style === "dots")
        paths.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.46"/>`);
      else
        paths.push(
          `<rect x="${x}" y="${y}" width="1" height="1" rx="${state.style === "rounded" ? 0.27 : 0}"/>`,
        );
    }
  }
  for (const [left, top] of finderOrigins) {
    const x = left + margin;
    const y = top + margin;
    if (state.style === "dots") {
      paths.push(
        `<circle cx="${x + 3.5}" cy="${y + 3.5}" r="3.5"/><circle cx="${x + 3.5}" cy="${y + 3.5}" r="2.5" fill="white"/><circle cx="${x + 3.5}" cy="${y + 3.5}" r="1.5"/>`,
      );
    } else {
      const radius = state.style === "rounded" ? 1.7 : 0;
      paths.push(
        `<rect x="${x}" y="${y}" width="7" height="7" rx="${radius}"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="${radius * 0.7}" fill="white"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${radius * 0.45}"/>`,
      );
    }
  }
  let logo = "";
  if ($("logo-enabled").checked && state.logo) {
    const box = (count * Number($("logo-size").value)) / 100;
    const center = dimension / 2;
    const available = box * 0.83;
    const ratio = state.logoWidth / state.logoHeight;
    const width = ratio >= 1 ? available : available * ratio;
    const height = ratio >= 1 ? available / ratio : available;
    logo = `<rect x="${center - box / 2}" y="${center - box / 2}" width="${box}" height="${box}" rx="${box * 0.22}" fill="white"/><image x="${center - width / 2}" y="${center - height / 2}" width="${width}" height="${height}" href="${state.logo}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 ${dimension} ${dimension}"><rect width="${dimension}" height="${dimension}" fill="white"/><g fill="${state.color}">${paths.join("")}</g>${logo}</svg>`;
}

function render() {
  clearTimeout(renderTimer);
  let value;
  let error = "";
  try {
    value = currentContent();
  } catch (failure) {
    error = failure.message;
  }
  const contentInput = $(state.mode === "url" ? "url-input" : "text-input");
  const showInputError = Boolean(error && contentInput.value.trim());
  $("input-error").textContent = showInputError ? error : "";
  $("input-error").hidden = !showInputError;
  contentInput.setAttribute("aria-invalid", String(showInputError));
  const colorValid = colorContrast(state.color) >= 4.5;
  $("color-error").hidden = colorValid;
  state.valid = !error && colorValid;
  $("download-button").disabled = !state.valid || state.busy;
  $("preview-unavailable").hidden = state.valid;
  $("qr-preview").hidden = !state.valid;
  $("preview-caption").hidden = !state.valid;
  if (!state.valid) {
    state.svg = "";
    $("qr-preview").replaceChildren();
    $("qr-preview").setAttribute("aria-label", "Xem trước mã QR");
    $("preview-destination").textContent = "";
    return;
  }
  try {
    state.svg = buildSvg(value);
    $("qr-preview").innerHTML = state.svg;
    $("qr-preview").setAttribute("aria-label", "Mã QR cho " + value);
    $("preview-destination").textContent =
      state.mode === "url"
        ? new URL(value).host + new URL(value).pathname.replace(/\/$/, "")
        : value;
  } catch {
    state.valid = false;
    state.svg = "";
    $("download-button").disabled = true;
    $("qr-preview").hidden = true;
    $("preview-caption").hidden = true;
    $("preview-unavailable").hidden = false;
    $("input-error").hidden = false;
    $("input-error").textContent =
      "Không thể tạo mã với nội dung này. Hãy rút ngắn nội dung và thử lại.";
  }
}

function setMode(mode) {
  state.mode = mode;
  for (const name of ["url", "text"]) {
    const selected = name === mode;
    $(name + "-tab").classList.toggle("active", selected);
    $(name + "-tab").setAttribute("aria-selected", String(selected));
    $(name + "-tab").tabIndex = selected ? 0 : -1;
    $(name + "-panel").hidden = !selected;
  }
  $("content-hint").textContent =
    mode === "url"
      ? "Mã QR mở trực tiếp đường dẫn bạn nhập."
      : "Văn bản được lưu trực tiếp trong mã. Hỗ trợ tiếng Việt.";
  render();
}

for (const mode of ["url", "text"]) {
  $(mode + "-tab").addEventListener("click", () => setMode(mode));
  $(mode + "-tab").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? "url"
        : event.key === "End"
          ? "text"
          : mode === "url"
            ? "text"
            : "url";
    setMode(next);
    $(next + "-tab").focus();
  });
  $(mode + "-input").addEventListener("input", () => {
    state.valid = false;
    $("download-button").disabled = true;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 160);
  });
}

document.querySelectorAll("[data-style]").forEach((button) => {
  button.addEventListener("click", () => {
    state.style = button.dataset.style;
    document.querySelectorAll("[data-style]").forEach((item) => {
      item.classList.toggle("selected", item === button);
      item.setAttribute("aria-pressed", String(item === button));
    });
    render();
  });
});

function setColor(color) {
  state.color = color;
  $("custom-color").value = color;
  document.querySelectorAll("[data-color]").forEach((item) => {
    const selected = item.dataset.color === color;
    item.classList.toggle("selected", selected);
    item.setAttribute("aria-pressed", String(selected));
  });
  render();
}
document
  .querySelectorAll("[data-color]")
  .forEach((button) =>
    button.addEventListener("click", () => setColor(button.dataset.color)),
  );
$("custom-color").addEventListener("input", (event) =>
  setColor(event.target.value),
);
$("logo-enabled").addEventListener("change", () => {
  $("logo-controls").hidden = !$("logo-enabled").checked;
  render();
});
$("logo-size").addEventListener("input", () => {
  $("logo-size-value").value = $("logo-size").value + "%";
  render();
});

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new Error(
          "Không đọc được hình ảnh. Hãy chọn tệp PNG, JPG hoặc WebP khác.",
        ),
      );
    image.src = source;
  });
}

async function importLogo(file) {
  if (!file) return;
  const request = ++logoRequest;
  $("logo-error").hidden = true;
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    $("logo-error").textContent =
      "Chọn ảnh PNG, JPG hoặc WebP có dung lượng tối đa 5 MB.";
    $("logo-error").hidden = false;
    return;
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const scale = Math.min(
      1,
      800 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    if (request !== logoRequest) return;
    state.logo = canvas.toDataURL("image/png");
    state.logoWidth = canvas.width;
    state.logoHeight = canvas.height;
    $("logo-thumbnail").src = state.logo;
    $("logo-thumbnail").hidden = false;
    $("logo-placeholder").setAttribute("hidden", "");
    $("logo-name").textContent = file.name;
    $("upload-button").textContent = "Đổi logo";
    render();
    showToast("Đã thêm logo của bạn.");
  } catch (failure) {
    if (request === logoRequest) {
      $("logo-error").textContent = failure.message;
      $("logo-error").hidden = false;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
$("upload-button").addEventListener("click", () => $("logo-file").click());
$("logo-file").addEventListener("change", (event) => {
  importLogo(event.target.files[0]);
  event.target.value = "";
});
for (const name of ["dragenter", "dragover"])
  $("drop-zone").addEventListener(name, (event) => {
    event.preventDefault();
    $("drop-zone").classList.add("dragover");
  });
for (const name of ["dragleave", "drop"])
  $("drop-zone").addEventListener(name, (event) => {
    event.preventDefault();
    $("drop-zone").classList.remove("dragover");
  });
$("drop-zone").addEventListener("drop", (event) =>
  importLogo(event.dataTransfer.files[0]),
);

$("export-format").addEventListener("change", () => {
  const vector = $("export-format").value === "svg";
  $("resolution-field").hidden = vector;
  $("export-hint").textContent = vector
    ? "Định dạng vector, phóng lớn vẫn sắc nét."
    : "Ảnh sắc nét, sẵn sàng để in và chia sẻ.";
});

function saveFile(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}

$("download-button").addEventListener("click", async () => {
  render();
  if (!state.valid || state.busy) return;
  const svg = state.svg;
  const format = $("export-format").value;
  const size = Number($("export-size").value);
  const content = currentContent();
  const basename =
    state.mode === "url"
      ? "qr-" + new URL(content).hostname.replace(/[^a-z0-9.-]/gi, "-")
      : "qr-van-ban";
  state.busy = true;
  $("download-button").disabled = true;
  $("download-button").querySelector("span").textContent = "Đang xuất mã QR…";
  let objectUrl;
  try {
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    if (format === "svg") saveFile(svgBlob, basename + ".svg");
    else {
      objectUrl = URL.createObjectURL(svgBlob);
      const image = await loadImage(objectUrl);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d").drawImage(image, 0, 0, size, size);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob)
        throw new Error("Không thể xuất ảnh. Hãy thử tải định dạng SVG.");
      saveFile(blob, basename + ".png");
    }
    showToast("Đã tải mã QR. Hãy quét thử trước khi in hàng loạt.");
  } catch (failure) {
    showToast(failure.message || "Chưa thể tải mã QR. Vui lòng thử lại.");
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    state.busy = false;
    $("download-button").querySelector("span").textContent = "Tải mã QR";
    $("download-button").disabled = !state.valid;
  }
});

$("reset-button").addEventListener("click", () => {
  logoRequest += 1;
  $("url-input").value = "";
  $("text-input").value = "";
  state.logo = "";
  state.logoWidth = 1;
  state.logoHeight = 1;
  $("logo-thumbnail").removeAttribute("src");
  $("logo-thumbnail").hidden = true;
  $("logo-placeholder").removeAttribute("hidden");
  $("logo-name").textContent = "Chưa chọn logo";
  $("upload-button").textContent = "Chọn logo";
  $("logo-file").value = "";
  $("logo-enabled").checked = true;
  $("logo-controls").hidden = false;
  $("logo-size").value = "22";
  $("logo-size-value").value = "22%";
  $("logo-error").hidden = true;
  $("export-format").value = "png";
  $("export-size").value = "2048";
  $("export-format").dispatchEvent(new Event("change"));
  document.querySelector('[data-style="dots"]').click();
  setColor(defaultColor);
  setMode("url");
  showToast("Đã khôi phục cài đặt ban đầu.");
});

$("help-button").addEventListener("click", () => $("help-dialog").showModal());
$("close-help").addEventListener("click", () => $("help-dialog").close());
$("help-done").addEventListener("click", () => $("help-dialog").close());
$("help-dialog").addEventListener("click", (event) => {
  if (event.target === $("help-dialog")) $("help-dialog").close();
});

render();
