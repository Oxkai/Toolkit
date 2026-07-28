/**
 * PDF form (AcroForm) reading + filling, built on pdf-lib only (no pdfjs), so it
 * runs anywhere — renderer and plain Node tests alike.
 */

import { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList } from "pdf-lib";

export type FormFieldType = "text" | "checkbox" | "dropdown" | "radio" | "optionlist";

export interface FormField {
  name: string;
  type: FormFieldType;
  value: string | boolean | string[];
  options?: string[];
}

/** Read the fillable fields (and their current values) from a PDF's AcroForm. */
export async function getFormFields(bytes: Uint8Array): Promise<FormField[]> {
  const doc = await PDFDocument.load(bytes);
  const form = doc.getForm();
  return form.getFields().map((field): FormField => {
    const name = field.getName();
    if (field instanceof PDFTextField) {
      return { name, type: "text", value: field.getText() ?? "" };
    }
    if (field instanceof PDFCheckBox) {
      return { name, type: "checkbox", value: field.isChecked() };
    }
    if (field instanceof PDFDropdown) {
      return { name, type: "dropdown", value: field.getSelected()[0] ?? "", options: field.getOptions() };
    }
    if (field instanceof PDFRadioGroup) {
      return { name, type: "radio", value: field.getSelected() ?? "", options: field.getOptions() };
    }
    if (field instanceof PDFOptionList) {
      return { name, type: "optionlist", value: field.getSelected(), options: field.getOptions() };
    }
    return { name, type: "text", value: "" };
  });
}

export type FieldValue = string | boolean | string[];

/** Apply values to a PDF's form fields; optionally flatten (bake in, no longer editable). */
export async function fillForm(
  bytes: Uint8Array,
  values: Record<string, FieldValue>,
  flatten: boolean,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) {
      continue;
    }
    const v = values[name];
    try {
      if (field instanceof PDFTextField && typeof v === "string") {
        field.setText(v);
      } else if (field instanceof PDFCheckBox) {
        if (v) {
          field.check();
        } else {
          field.uncheck();
        }
      } else if (field instanceof PDFDropdown && typeof v === "string") {
        if (v) {
          field.select(v);
        }
      } else if (field instanceof PDFRadioGroup && typeof v === "string") {
        if (v) {
          field.select(v);
        }
      } else if (field instanceof PDFOptionList && Array.isArray(v)) {
        if (v.length > 0) {
          field.select(v);
        }
      }
    } catch {
      // Ignore a single field that rejects a value; keep filling the rest.
    }
  }
  if (flatten) {
    form.flatten();
  }
  return doc.save();
}
