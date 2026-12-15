import { supabase } from "./supabase.js";
import { debounce, escapeHtml } from "./format.js";
import {
  confirmDialog, emptyState, errorState, icon, loadingState, openModal, pageHeader, toast,
} from "./ui.js";

// Motor CRUD reutilizable para las vistas de administración.
// Configuración: table, columns, fields, filter, searchColumns, rowActions,
// customCreate, onSave, canCreate/canEdit/canDelete (bool o función).

function toOptions(items = []) {
  return items.map((item) =>
    typeof item === "string" ? { value: item, label: item } : item
  );
}

function allowed(flag, row) {
  return typeof flag === "function" ? Boolean(flag(row)) : flag !== false;
}

export function createCrud(container, ctx, config) {
  const idKey = config.idKey ?? "id";
  const state = { rows: [], query: "", filter: config.filter?.value ?? "" };
  let disposed = false;

  const createButton = config.canCreate === false
    ? ""
    : `<button type="button" class="btn btn-primary" data-create>${icon("plus")} ${escapeHtml(config.createLabel ?? "Nuevo")}</button>`;

  container.innerHTML = `
    ${config.hideHeader ? "" : pageHeader(config.title, config.subtitle ?? "", createButton)}
    <section class="card crud-card">
      ${(config.searchColumns?.length || config.filter) ? `
        <div class="toolbar">
          ${config.searchColumns?.length ? `
            <div class="search-box">
              ${icon("search")}
              <input class="input" type="search" data-search
                placeholder="${escapeHtml(config.searchPlaceholder ?? "Buscar…")}" aria-label="Buscar">
            </div>` : ""}
          ${config.filter ? `
            <select class="input select-inline" data-filter aria-label="${escapeHtml(config.filter.label ?? "Filtrar")}">
              ${toOptions(config.filter.options).map((option) => `
                <option value="${escapeHtml(String(option.value))}" ${String(option.value) === String(state.filter) ? "selected" : ""}>
                  ${escapeHtml(option.label)}
                </option>`).join("")}
            </select>` : ""}
        </div>` : ""}
      <div data-table>${loadingState()}</div>
    </section>`;

  const tableEl = container.querySelector("[data-table]");

  function customActions(row) {
    if (typeof config.rowActions === "function") return config.rowActions(row, ctx) ?? [];
    return config.rowActions ?? [];
  }

  function renderRows() {
    if (!state.rows.length) {
      tableEl.innerHTML = emptyState({
        title: config.emptyTitle ?? "Sin registros",
        text: config.emptyText ?? "Aún no hay información para mostrar.",
        action: config.canCreate === false ? "" : createButton.replace("data-create", "data-create-empty"),
        icon: config.emptyIcon ?? "spark",
      });
      tableEl.querySelector("[data-create-empty]")?.addEventListener("click", handleCreate);
      return;
    }

    const columns = config.columns ?? [];
    const hasActions = config.canEdit !== false || config.canDelete !== false || config.rowActions;

    tableEl.innerHTML = `
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              ${columns.map((column) => `<th>${escapeHtml(column.label ?? column.key)}</th>`).join("")}
              ${hasActions ? '<th class="th-actions">Acciones</th>' : ""}
            </tr>
          </thead>
          <tbody>
            ${state.rows.map((row) => {
              const actions = customActions(row);
              const buttons = [];
              if (allowed(config.canEdit, row)) {
                buttons.push(`<button type="button" class="icon-btn" data-edit="${escapeHtml(String(row[idKey]))}" title="Editar" aria-label="Editar">${icon("edit", 16)}</button>`);
              }
              actions.forEach((action, index) => {
                buttons.push(`<button type="button" class="btn btn-xs ${action.variant ?? "btn-ghost"}" data-row-action="${index}" data-id="${escapeHtml(String(row[idKey]))}">
                  ${action.icon ? icon(action.icon, 14) : ""}${escapeHtml(action.label)}
                </button>`);
              });
              if (allowed(config.canDelete, row)) {
                buttons.push(`<button type="button" class="icon-btn icon-danger" data-delete="${escapeHtml(String(row[idKey]))}" title="Eliminar" aria-label="Eliminar">${icon("trash", 16)}</button>`);
              }
              return `
                <tr>
                  ${columns.map((column) => `
                    <td data-label="${escapeHtml(column.label ?? column.key)}" class="${column.className ?? ""}">
                      ${column.render ? column.render(row, ctx) : escapeHtml(String(row[column.key] ?? "—"))}
                    </td>`).join("")}
                  ${hasActions ? `<td class="td-actions"><div class="row-actions">${buttons.join("")}</div></td>` : ""}
                </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`;
  }

  async function load() {
    if (disposed) return;
    tableEl.innerHTML = loadingState();
    try {
      let query = supabase.from(config.table).select(config.select ?? "*");

      for (const filterRule of [].concat(config.baseFilter ?? [])) {
        if (filterRule?.column) query = query.eq(filterRule.column, filterRule.value);
      }
      if (state.filter && config.filter?.column) query = query.eq(config.filter.column, state.filter);

      if (state.query && config.searchColumns?.length) {
        const term = state.query.replace(/[%,()]/g, " ").trim();
        if (term) {
          query = query.or(config.searchColumns.map((column) => `${column}.ilike.%${term}%`).join(","));
        }
      }

      if (config.order) {
        query = query.order(config.order.column, { ascending: config.order.ascending ?? false });
      }
      query = query.limit(config.limit ?? 200);

      const { data, error } = await query;
      if (error) throw error;
      state.rows = data ?? [];
      renderRows();
    } catch (error) {
      tableEl.innerHTML = errorState(error.message ?? "No se pudo cargar la información.");
    }
  }

  async function remove(row) {
    const ok = await confirmDialog({
      title: config.deleteTitle ?? "Eliminar registro",
      message: config.deleteMessage ?? "Esta acción no se puede deshacer.",
      confirmLabel: "Eliminar",
      danger: true,
    });
    if (!ok) return;

    const { error } = await supabase.from(config.table).delete().eq(idKey, row[idKey]);
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast("Registro eliminado", "success");
    load();
  }

  async function openForm(row = null) {
    const fields = (config.fields ?? [])
      .filter((field) => !(row && field.hideOnEdit))
      .map((field) => ({ ...field }));

    for (const field of fields) {
      if (field.type === "select") {
        const items = field.load ? await field.load(row, ctx) : field.options;
        field._options = toOptions(items ?? []);
      }
    }

    const form = document.createElement("form");
    form.className = "form-grid";
    form.innerHTML = fields.map((field) => renderField(field, row)).join("");

    const modal = openModal({
      title: row
        ? (config.editLabel ?? `Editar ${config.singular ?? config.title}`)
        : (config.createLabel ?? `Nuevo ${config.singular ?? config.title}`),
      body: form,
      size: config.formSize ?? "md",
      actions: [
        { label: "Cancelar" },
        {
          label: row ? "Guardar cambios" : "Crear",
          variant: "btn-primary",
          onClick: async () => {
            if (!form.reportValidity()) return false;
            const payload = collectForm(form, fields);
            try {
              if (config.onSave) {
                await config.onSave(payload, row, ctx);
              } else if (row) {
                const { error } = await supabase.from(config.table).update(payload).eq(idKey, row[idKey]);
                if (error) throw error;
              } else {
                const { error } = await supabase.from(config.table).insert(payload);
                if (error) throw error;
              }
              toast(row ? "Cambios guardados" : "Registro creado", "success");
              await load();
              return true;
            } catch (error) {
              toast(error.message ?? "No se pudo guardar", "error");
              return false;
            }
          },
        },
      ],
    });

    setTimeout(() => form.querySelector("input, select, textarea")?.focus(), 60);
    return modal;
  }

  function handleCreate() {
    if (config.customCreate) config.customCreate(ctx, load);
    else openForm().catch((error) => toast(error.message ?? "No se pudo abrir el formulario", "error"));
  }

  container.querySelector("[data-create]")?.addEventListener("click", handleCreate);

  const searchInput = container.querySelector("[data-search]");
  if (searchInput) {
    searchInput.addEventListener("input", debounce(() => {
      state.query = searchInput.value.trim();
      load();
    }, 300));
  }

  const filterSelect = container.querySelector("[data-filter]");
  if (filterSelect) {
    filterSelect.addEventListener("change", () => {
      state.filter = filterSelect.value;
      load();
    });
  }

  tableEl.addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    const id = target.dataset.edit ?? target.dataset.delete ?? target.dataset.id;
    const row = state.rows.find((item) => String(item[idKey]) === String(id));
    if (!row) return;

    if ("edit" in target.dataset) {
      openForm(row).catch((error) => toast(error.message ?? "No se pudo abrir el formulario", "error"));
      return;
    }
    if ("delete" in target.dataset) {
      remove(row);
      return;
    }
    if ("rowAction" in target.dataset) {
      const action = customActions(row)[Number(target.dataset.rowAction)];
      if (!action) return;
      target.disabled = true;
      try {
        const result = await action.onClick(row, ctx);
        if (result !== false) await load();
      } catch (error) {
        toast(error.message ?? "La acción falló", "error");
      } finally {
        target.disabled = false;
      }
    }
  });

  load();

  return {
    reload: load,
    state,
    dispose: () => { disposed = true; },
  };
}

// ---------------------------------------------------------------------------
// Formularios
// ---------------------------------------------------------------------------
function fieldValue(field, row) {
  if (row && row[field.key] !== undefined) {
    return field.formatValue ? field.formatValue(row[field.key]) : row[field.key];
  }
  return field.default ?? null;
}

function renderField(field, row) {
  const value = fieldValue(field, row);
  const id = `field-${field.key}`;
  const required = field.required ? "required" : "";
  const disabled = field.readOnly ? "readonly" : "";
  const placeholder = escapeHtml(field.placeholder ?? "");
  const hint = field.hint ? `<small class="field-hint">${escapeHtml(field.hint)}</small>` : "";

  let input;
  switch (field.type) {
    case "hidden":
      return `<input type="hidden" name="${field.key}" value="${escapeHtml(String(value ?? ""))}">`;
    case "textarea":
      input = `<textarea class="input" id="${id}" name="${field.key}" rows="${field.rows ?? 3}" ${required} ${disabled} placeholder="${placeholder}">${escapeHtml(String(value ?? ""))}</textarea>`;
      break;
    case "select":
      input = `
        <select class="input" id="${id}" name="${field.key}" ${required}>
          ${field.placeholder ? `<option value="">${escapeHtml(field.placeholder)}</option>` : ""}
          ${(field._options ?? []).map((option) => `
            <option value="${escapeHtml(String(option.value))}" ${String(option.value) === String(value ?? "") ? "selected" : ""}>
              ${escapeHtml(option.label)}
            </option>`).join("")}
        </select>`;
      break;
    case "checkbox":
      return `
        <div class="field ${field.full ? "field-full" : ""}">
          <label class="switch" for="${id}">
            <input type="checkbox" id="${id}" name="${field.key}" ${value ? "checked" : ""}>
            <span class="switch-track"></span>
            <span>${escapeHtml(field.label)}</span>
          </label>
          ${hint}
        </div>`;
    case "money":
      input = `<div class="input-prefix"><span>$</span><input class="input" type="number" step="0.01" min="0" id="${id}" name="${field.key}" value="${value != null ? (Number(value) / 100).toFixed(2) : ""}" ${required}></div>`;
      break;
    case "number":
      input = `<input class="input" type="number" step="${field.step ?? 1}" min="${field.min ?? ""}" id="${id}" name="${field.key}" value="${value ?? ""}" ${required}>`;
      break;
    case "date":
      input = `<input class="input" type="date" id="${id}" name="${field.key}" value="${value ?? ""}" ${required}>`;
      break;
    case "time":
      input = `<input class="input" type="time" id="${id}" name="${field.key}" value="${value ? String(value).slice(0, 5) : ""}" ${required}>`;
      break;
    case "datetime":
      input = `<input class="input" type="datetime-local" id="${id}" name="${field.key}" value="${value ? String(value).slice(0, 16) : ""}" ${required}>`;
      break;
    case "email":
      input = `<input class="input" type="email" id="${id}" name="${field.key}" value="${escapeHtml(String(value ?? ""))}" ${required} ${disabled} placeholder="${placeholder}">`;
      break;
    case "password":
      input = `<input class="input" type="password" id="${id}" name="${field.key}" value="${escapeHtml(String(value ?? ""))}" ${required} minlength="8" autocomplete="new-password" placeholder="${placeholder}">`;
      break;
    default:
      input = `<input class="input" type="${field.type ?? "text"}" id="${id}" name="${field.key}" value="${escapeHtml(String(value ?? ""))}" ${required} ${disabled} placeholder="${placeholder}">`;
  }

  return `
    <div class="field ${field.full ? "field-full" : ""}">
      <label for="${id}">${escapeHtml(field.label)}${field.required ? " *" : ""}</label>
      ${input}
      ${hint}
    </div>`;
}

function collectForm(form, fields) {
  const fd = new FormData(form);
  const payload = {};

  for (const field of fields) {
    if (field.type === "checkbox") {
      payload[field.key] = form.querySelector(`[name="${field.key}"]`)?.checked ?? false;
      continue;
    }
    let value = fd.get(field.key);
    if (value === "") value = null;
    if (value !== null) {
      if (field.type === "number") value = Number(value);
      else if (field.type === "money") value = Math.round(Number(value) * 100);
      else if (field.type === "datetime") value = new Date(String(value)).toISOString();
    }
    payload[field.key] = value;
  }

  return payload;
}
