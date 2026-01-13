use std::fmt::Write as _;
use std::mem;

use wit_bindgen_core::wit_parser::{
    Docs, Enum, Flags, Function, FunctionKind, Handle, InterfaceId, Record, Resolve,
    Result_, Stream, Tuple, Type, TypeDefKind, TypeId, Variant, World, WorldKey,
};
use wit_bindgen_core::{uwrite, uwriteln, Source};
use wrpc_introspect::rpc_func_name;

use crate::{to_js_ident, to_js_type, Deps, Identifier, JsWrpc};

fn js_func_name(func: &Function) -> String {
    match &func.kind {
        FunctionKind::Constructor(..) => to_js_ident(
            func.name
                .strip_prefix("[constructor]")
                .expect("failed to strip `[constructor]` prefix"),
        ),
        FunctionKind::Static(..) => {
            let name = func
                .name
                .strip_prefix("[static]")
                .expect("failed to strip `[static]` prefix");
            let (head, tail) = name.split_once('.').expect("failed to split on `.`");
            format!(
                "{}_{}",
                to_js_ident(head),
                to_js_ident(tail)
            )
        }
        FunctionKind::Method(..) => {
            let name = func
                .name
                .strip_prefix("[method]")
                .expect("failed to strip `[method]` prefix");
            let (_head, tail) = name.split_once('.').expect("failed to split on `.`");
            to_js_ident(tail)
        }
        FunctionKind::Freestanding => to_js_ident(&func.name),
    }
}

pub struct InterfaceGenerator<'a> {
    pub src: Source,
    #[allow(dead_code)]
    pub(super) identifier: Identifier<'a>,
    pub in_import: bool,
    pub(super) gen: &'a mut JsWrpc,
    pub resolve: &'a Resolve,
    pub deps: Deps,
}

impl InterfaceGenerator<'_> {
    pub fn types(&mut self, id: InterfaceId) {
        let interface = &self.resolve.interfaces[id];
        for (name, id) in &interface.types {
            self.define_type(name, *id);
        }
    }

    pub fn define_type(&mut self, name: &str, id: TypeId) {
        let ty = &self.resolve.types[id];
        match &ty.kind {
            TypeDefKind::Record(record) => self.type_record(id, name, record, &ty.docs),
            TypeDefKind::Flags(flags) => self.type_flags(id, name, flags, &ty.docs),
            TypeDefKind::Tuple(tuple) => self.type_tuple(id, name, tuple, &ty.docs),
            TypeDefKind::Enum(en) => self.type_enum(id, name, en, &ty.docs),
            TypeDefKind::Variant(variant) => self.type_variant(id, name, variant, &ty.docs),
            TypeDefKind::Option(t) => self.type_option(id, name, t, &ty.docs),
            TypeDefKind::Result(r) => self.type_result(id, name, r, &ty.docs),
            TypeDefKind::List(t) => self.type_list(id, name, t, &ty.docs),
            TypeDefKind::Future(t) => self.type_future(id, name, t, &ty.docs),
            TypeDefKind::Stream(s) => self.type_stream(id, name, s, &ty.docs),
            TypeDefKind::Type(t) => self.type_alias(id, name, t, &ty.docs),
            TypeDefKind::Handle(h) => self.type_handle(id, name, h, &ty.docs),
            TypeDefKind::Resource => self.type_resource(id, name, &ty.docs),
            TypeDefKind::Unknown => unreachable!()
        }
    }

    fn print_docs(&mut self, docs: &Docs) {
        if let Some(contents) = &docs.contents {
            self.src.push_str("/**\n");
            for line in contents.lines() {
                self.src.push_str(" * ");
                self.src.push_str(line);
                self.src.push_str("\n");
            }
            self.src.push_str(" */\n");
        }
    }

    fn print_ty(&mut self, ty: &Type) {
        match ty {
            Type::Bool => self.src.push_str("boolean"),
            Type::U8 | Type::U16 | Type::U32 | Type::S8 | Type::S16 | Type::S32 => {
                self.src.push_str("number")
            }
            Type::U64 | Type::S64 => self.src.push_str("bigint"),
            Type::F32 | Type::F64 => self.src.push_str("number"),
            Type::Char | Type::String => self.src.push_str("string"),
            Type::Id(id) => {
                let ty = &self.resolve.types[*id];
                match &ty.kind {
                    TypeDefKind::Type(t) => self.print_ty(t),
                    TypeDefKind::List(t) => {
                        if matches!(t, Type::U8) {
                            self.src.push_str("Uint8Array");
                        } else {
                            self.src.push_str("Array<");
                            self.print_ty(t);
                            self.src.push_str(">");
                        }
                    }
                    TypeDefKind::Option(t) => {
                        self.print_ty(t);
                        self.src.push_str(" | null");
                    }
                    TypeDefKind::Result(r) => {
                        self.src.push_str("{ ok: ");
                        match &r.ok {
                            Some(t) => self.print_ty(t),
                            None => self.src.push_str("void"),
                        }
                        self.src.push_str(" } | { err: ");
                        match &r.err {
                            Some(t) => self.print_ty(t),
                            None => self.src.push_str("void"),
                        }
                        self.src.push_str(" }");
                    }
                    TypeDefKind::Tuple(tuple) => {
                        self.src.push_str("[");
                        for (i, t) in tuple.types.iter().enumerate() {
                            if i > 0 {
                                self.src.push_str(", ");
                            }
                            self.print_ty(t);
                        }
                        self.src.push_str("]");
                    }
                    TypeDefKind::Record(_)
                    | TypeDefKind::Enum(_)
                    | TypeDefKind::Flags(_)
                    | TypeDefKind::Variant(_) => {
                        let name = ty.name.as_ref().expect("type must have a name");
                        self.src.push_str(&to_js_type(name));
                    }
                    TypeDefKind::Future(t) => {
                        self.src.push_str("Promise<");
                        match t {
                            Some(t) => self.print_ty(t),
                            None => self.src.push_str("void"),
                        }
                        self.src.push_str(">");
                    }
                    TypeDefKind::Stream(s) => {
                        self.src.push_str("AsyncIterable<");
                        match &s.element {
                            Some(t) => self.print_ty(t),
                            None => self.src.push_str("void"),
                        }
                        self.src.push_str(">");
                    }
                    TypeDefKind::Handle(_) | TypeDefKind::Resource => {
                        self.src.push_str("Uint8Array"); // Resource handles are opaque bytes
                    }
                    TypeDefKind::Unknown => {
                        self.src.push_str("unknown");
                    }
                }
            }
        }
    }

    fn type_record(&mut self, _id: TypeId, name: &str, record: &Record, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);

        // Generate JSDoc typedef
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @typedef {{Object}} {type_name}");
        for field in &record.fields {
            uwrite!(self.src, " * @property {{");
            self.print_ty(&field.ty);
            uwriteln!(self.src, "}} {} - {}", to_js_ident(&field.name),
                field.docs.contents.as_deref().unwrap_or(""));
        }
        uwriteln!(self.src, " */\n");

        // Generate read function
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * Read a {type_name} from a reader.");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteReader}} r");
        uwriteln!(self.src, " * @returns {{Promise<{type_name}>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function read{type_name}(r) {{");
        self.src.push_str("  return {\n");
        for field in &record.fields {
            let field_name = to_js_ident(&field.name);
            uwrite!(self.src, "    {field_name}: await ");
            self.print_read_ty(&field.ty, "r");
            self.src.push_str(",\n");
        }
        self.src.push_str("  };\n");
        self.src.push_str("}\n\n");

        // Generate write function
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * Write a {type_name} to a writer.");
        uwriteln!(self.src, " * @param {{{type_name}}} v");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteWriter}} w");
        uwriteln!(self.src, " * @returns {{Promise<void>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function write{type_name}(v, w) {{");
        for field in &record.fields {
            let field_name = to_js_ident(&field.name);
            self.src.push_str("  await ");
            self.print_write_ty(&field.ty, &format!("v.{field_name}"), "w");
            self.src.push_str(";\n");
        }
        self.src.push_str("}\n\n");
    }

    fn type_enum(&mut self, _id: TypeId, name: &str, en: &Enum, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);

        // Generate enum as string union type
        uwriteln!(self.src, "/**");
        uwrite!(self.src, " * @typedef {{");
        for (i, case) in en.cases.iter().enumerate() {
            if i > 0 {
                self.src.push_str(" | ");
            }
            uwrite!(self.src, "\"{}\"", case.name);
        }
        uwriteln!(self.src, "}} {type_name}");
        uwriteln!(self.src, " */\n");

        // Generate lookup object
        uwriteln!(self.src, "/** @type {{Object.<string, number>}} */");
        uwrite!(self.src, "export const {type_name}Values = {{");
        for (i, case) in en.cases.iter().enumerate() {
            if i > 0 {
                self.src.push_str(",");
            }
            uwrite!(self.src, " \"{}\": {i}", case.name);
        }
        self.src.push_str(" };\n\n");

        // Reverse lookup
        uwriteln!(self.src, "/** @type {{Object.<number, string>}} */");
        uwrite!(self.src, "export const {type_name}Names = {{");
        for (i, case) in en.cases.iter().enumerate() {
            if i > 0 {
                self.src.push_str(",");
            }
            uwrite!(self.src, " {i}: \"{}\"", case.name);
        }
        self.src.push_str(" };\n\n");

        // Generate read function
        self.deps.wrpc_core();
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteReader}} r");
        uwriteln!(self.src, " * @returns {{Promise<{type_name}>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function read{type_name}(r) {{");
        uwriteln!(self.src, "  const disc = await wrpc.decodeU32(r);");
        uwriteln!(self.src, "  const name = {type_name}Names[disc];");
        uwriteln!(self.src, "  if (name === undefined) throw new Error(`Invalid {type_name} discriminant: ${{disc}}`);");
        uwriteln!(self.src, "  return name;");
        self.src.push_str("}\n\n");

        // Generate write function
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @param {{{type_name}}} v");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteWriter}} w");
        uwriteln!(self.src, " * @returns {{Promise<void>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function write{type_name}(v, w) {{");
        uwriteln!(self.src, "  const disc = {type_name}Values[v];");
        uwriteln!(self.src, "  if (disc === undefined) throw new Error(`Invalid {type_name} value: ${{v}}`);");
        uwriteln!(self.src, "  await wrpc.writeU32(disc, w);");
        self.src.push_str("}\n\n");
    }

    fn type_variant(&mut self, _id: TypeId, name: &str, variant: &Variant, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);

        // Generate variant as discriminated union type
        uwriteln!(self.src, "/**");
        for (i, case) in variant.cases.iter().enumerate() {
            if i > 0 {
                uwrite!(self.src, " *");
            }
            uwrite!(self.src, " * @typedef {{{{ tag: \"{}\", val: ", case.name);
            match &case.ty {
                Some(t) => self.print_ty(t),
                None => self.src.push_str("void"),
            }
            uwriteln!(self.src, " }}}}");
        }
        uwrite!(self.src, " * @typedef {{");
        for (i, case) in variant.cases.iter().enumerate() {
            if i > 0 {
                self.src.push_str(" | ");
            }
            uwrite!(self.src, "{{ tag: \"{}\", val: ", case.name);
            match &case.ty {
                Some(t) => self.print_ty(t),
                None => self.src.push_str("void"),
            }
            self.src.push_str(" }");
        }
        uwriteln!(self.src, "}} {type_name}");
        uwriteln!(self.src, " */\n");

        // Generate read function
        self.deps.wrpc_core();
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteReader}} r");
        uwriteln!(self.src, " * @returns {{Promise<{type_name}>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function read{type_name}(r) {{");
        uwriteln!(self.src, "  const disc = await wrpc.decodeU32(r);");
        uwriteln!(self.src, "  switch (disc) {{");
        for (i, case) in variant.cases.iter().enumerate() {
            uwrite!(self.src, "    case {i}: return {{ tag: \"{}\", val: ", case.name);
            match &case.ty {
                Some(t) => {
                    self.src.push_str("await ");
                    self.print_read_ty(t, "r");
                }
                None => self.src.push_str("undefined"),
            }
            self.src.push_str(" };\n");
        }
        uwriteln!(self.src, "    default: throw new Error(`Invalid {type_name} discriminant: ${{disc}}`);");
        self.src.push_str("  }\n");
        self.src.push_str("}\n\n");

        // Generate write function
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @param {{{type_name}}} v");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteWriter}} w");
        uwriteln!(self.src, " * @returns {{Promise<void>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function write{type_name}(v, w) {{");
        uwriteln!(self.src, "  switch (v.tag) {{");
        for (i, case) in variant.cases.iter().enumerate() {
            uwriteln!(self.src, "    case \"{}\":", case.name);
            uwriteln!(self.src, "      await wrpc.writeU32({i}, w);");
            if let Some(t) = &case.ty {
                self.src.push_str("      await ");
                self.print_write_ty(t, "v.val", "w");
                self.src.push_str(";\n");
            }
            self.src.push_str("      break;\n");
        }
        uwriteln!(self.src, "    default: throw new Error(`Invalid {type_name} tag: ${{v.tag}}`);");
        self.src.push_str("  }\n");
        self.src.push_str("}\n\n");
    }

    fn type_flags(&mut self, _id: TypeId, name: &str, flags: &Flags, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);

        // Generate flags as object with boolean properties
        uwriteln!(self.src, "/**");
        uwrite!(self.src, " * @typedef {{{{");
        for (i, flag) in flags.flags.iter().enumerate() {
            if i > 0 {
                self.src.push_str(",");
            }
            uwrite!(self.src, " {}: boolean", to_js_ident(&flag.name));
        }
        uwriteln!(self.src, " }}}} {type_name}");
        uwriteln!(self.src, " */\n");

        // Generate read function - flags encoded as u32 bitmap
        self.deps.wrpc_core();
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteReader}} r");
        uwriteln!(self.src, " * @returns {{Promise<{type_name}>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function read{type_name}(r) {{");
        uwriteln!(self.src, "  const bits = await wrpc.decodeU32(r);");
        self.src.push_str("  return {\n");
        for (i, flag) in flags.flags.iter().enumerate() {
            uwriteln!(self.src, "    {}: (bits & (1 << {i})) !== 0,", to_js_ident(&flag.name));
        }
        self.src.push_str("  };\n");
        self.src.push_str("}\n\n");

        // Generate write function
        uwriteln!(self.src, "/**");
        uwriteln!(self.src, " * @param {{{type_name}}} v");
        uwriteln!(self.src, " * @param {{import('@wrpc/core').ByteWriter}} w");
        uwriteln!(self.src, " * @returns {{Promise<void>}}");
        uwriteln!(self.src, " */");
        uwriteln!(self.src, "export async function write{type_name}(v, w) {{");
        uwriteln!(self.src, "  let bits = 0;");
        for (i, flag) in flags.flags.iter().enumerate() {
            uwriteln!(self.src, "  if (v.{}) bits |= (1 << {i});", to_js_ident(&flag.name));
        }
        uwriteln!(self.src, "  await wrpc.writeU32(bits, w);");
        self.src.push_str("}\n\n");
    }

    fn type_tuple(&mut self, _id: TypeId, _name: &str, _tuple: &Tuple, _docs: &Docs) {
        // Tuples are represented as JavaScript arrays, no special type needed
    }

    fn type_option(&mut self, _id: TypeId, _name: &str, _t: &Type, _docs: &Docs) {
        // Options use the built-in readOption/writeOption from @wrpc/core
    }

    fn type_result(&mut self, _id: TypeId, _name: &str, _r: &Result_, _docs: &Docs) {
        // Results use the built-in readResult/writeResult from @wrpc/core
    }

    fn type_list(&mut self, _id: TypeId, _name: &str, _t: &Type, _docs: &Docs) {
        // Lists use the built-in readList/writeList from @wrpc/core
    }

    fn type_future(&mut self, _id: TypeId, _name: &str, _t: &Option<Type>, _docs: &Docs) {
        // Futures are represented as Promises
    }

    fn type_stream(&mut self, _id: TypeId, _name: &str, _s: &Stream, _docs: &Docs) {
        // Streams are represented as AsyncIterables
    }

    fn type_alias(&mut self, _id: TypeId, name: &str, t: &Type, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);
        uwrite!(self.src, "/** @typedef {{");
        self.print_ty(t);
        uwriteln!(self.src, "}} {type_name} */\n");
    }

    fn type_handle(&mut self, _id: TypeId, name: &str, _h: &Handle, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);
        uwriteln!(self.src, "/** @typedef {{Uint8Array}} {type_name} - Resource handle */\n");
    }

    fn type_resource(&mut self, _id: TypeId, name: &str, docs: &Docs) {
        self.print_docs(docs);
        let type_name = to_js_type(name);
        uwriteln!(self.src, "/** @typedef {{Uint8Array}} {type_name} - Resource handle */\n");
    }

    fn print_read_ty(&mut self, ty: &Type, reader: &str) {
        self.deps.wrpc_core();
        match ty {
            Type::Bool => uwrite!(self.src, "wrpc.readBool({reader})"),
            Type::U8 => uwrite!(self.src, "wrpc.readU8({reader})"),
            Type::U16 => uwrite!(self.src, "wrpc.readU16({reader})"),
            Type::U32 => uwrite!(self.src, "wrpc.readU32({reader})"),
            Type::U64 => uwrite!(self.src, "wrpc.readU64({reader})"),
            Type::S8 => uwrite!(self.src, "wrpc.readS8({reader})"),
            Type::S16 => uwrite!(self.src, "wrpc.readS16({reader})"),
            Type::S32 => uwrite!(self.src, "wrpc.readS32({reader})"),
            Type::S64 => uwrite!(self.src, "wrpc.readS64({reader})"),
            Type::F32 => uwrite!(self.src, "wrpc.readF32({reader})"),
            Type::F64 => uwrite!(self.src, "wrpc.readF64({reader})"),
            Type::Char => uwrite!(self.src, "wrpc.readChar({reader})"),
            Type::String => uwrite!(self.src, "wrpc.readString({reader})"),
            Type::Id(id) => {
                let ty = &self.resolve.types[*id];
                match &ty.kind {
                    TypeDefKind::Type(t) => self.print_read_ty(t, reader),
                    TypeDefKind::List(t) => {
                        if matches!(t, Type::U8) {
                            uwrite!(self.src, "wrpc.readBytes({reader})");
                        } else {
                            uwrite!(self.src, "wrpc.readList({reader}, async (r) => ");
                            self.print_read_ty(t, "r");
                            self.src.push_str(")");
                        }
                    }
                    TypeDefKind::Option(t) => {
                        uwrite!(self.src, "wrpc.readOption({reader}, async (r) => ");
                        self.print_read_ty(t, "r");
                        self.src.push_str(")");
                    }
                    TypeDefKind::Result(r) => {
                        self.src.push_str("wrpc.readResult(");
                        uwrite!(self.src, "{reader}, ");
                        self.src.push_str("async (r) => ");
                        match &r.ok {
                            Some(t) => self.print_read_ty(t, "r"),
                            None => self.src.push_str("undefined"),
                        }
                        self.src.push_str(", async (r) => ");
                        match &r.err {
                            Some(t) => self.print_read_ty(t, "r"),
                            None => self.src.push_str("undefined"),
                        }
                        self.src.push_str(")");
                    }
                    TypeDefKind::Tuple(tuple) => {
                        self.src.push_str("(async () => [");
                        for (i, t) in tuple.types.iter().enumerate() {
                            if i > 0 {
                                self.src.push_str(", ");
                            }
                            self.src.push_str("await ");
                            self.print_read_ty(t, reader);
                        }
                        self.src.push_str("])()");
                    }
                    TypeDefKind::Record(_)
                    | TypeDefKind::Enum(_)
                    | TypeDefKind::Flags(_)
                    | TypeDefKind::Variant(_) => {
                        let name = ty.name.as_ref().expect("type must have a name");
                        uwrite!(self.src, "read{}({reader})", to_js_type(name));
                    }
                    TypeDefKind::Handle(_) | TypeDefKind::Resource => {
                        uwrite!(self.src, "wrpc.readBytes({reader})");
                    }
                    _ => {
                        self.src.push_str("undefined /* unsupported type */");
                    }
                }
            }
        }
    }

    fn print_write_ty(&mut self, ty: &Type, name: &str, writer: &str) {
        self.deps.wrpc_core();
        match ty {
            Type::Bool => uwrite!(self.src, "wrpc.writeBool({name}, {writer})"),
            Type::U8 => uwrite!(self.src, "wrpc.writeU8({name}, {writer})"),
            Type::U16 => uwrite!(self.src, "wrpc.writeU16({name}, {writer})"),
            Type::U32 => uwrite!(self.src, "wrpc.writeU32({name}, {writer})"),
            Type::U64 => uwrite!(self.src, "wrpc.writeU64({name}, {writer})"),
            Type::S8 => uwrite!(self.src, "wrpc.writeS8({name}, {writer})"),
            Type::S16 => uwrite!(self.src, "wrpc.writeS16({name}, {writer})"),
            Type::S32 => uwrite!(self.src, "wrpc.writeS32({name}, {writer})"),
            Type::S64 => uwrite!(self.src, "wrpc.writeS64({name}, {writer})"),
            Type::F32 => uwrite!(self.src, "wrpc.writeF32({name}, {writer})"),
            Type::F64 => uwrite!(self.src, "wrpc.writeF64({name}, {writer})"),
            Type::Char => uwrite!(self.src, "wrpc.writeChar({name}, {writer})"),
            Type::String => uwrite!(self.src, "wrpc.writeString({name}, {writer})"),
            Type::Id(id) => {
                let ty = &self.resolve.types[*id];
                match &ty.kind {
                    TypeDefKind::Type(t) => self.print_write_ty(t, name, writer),
                    TypeDefKind::List(t) => {
                        if matches!(t, Type::U8) {
                            uwrite!(self.src, "wrpc.writeBytes({name}, {writer})");
                        } else {
                            uwrite!(self.src, "wrpc.writeList({name}, {writer}, async (v, w) => ");
                            self.print_write_ty(t, "v", "w");
                            self.src.push_str(")");
                        }
                    }
                    TypeDefKind::Option(t) => {
                        uwrite!(self.src, "wrpc.writeOption({name}, {writer}, async (v, w) => ");
                        self.print_write_ty(t, "v", "w");
                        self.src.push_str(")");
                    }
                    TypeDefKind::Result(r) => {
                        uwrite!(self.src, "wrpc.writeResult({name}, {writer}, ");
                        self.src.push_str("async (v, w) => ");
                        match &r.ok {
                            Some(t) => self.print_write_ty(t, "v", "w"),
                            None => self.src.push_str("{}"),
                        }
                        self.src.push_str(", async (v, w) => ");
                        match &r.err {
                            Some(t) => self.print_write_ty(t, "v", "w"),
                            None => self.src.push_str("{}"),
                        }
                        self.src.push_str(")");
                    }
                    TypeDefKind::Tuple(tuple) => {
                        self.src.push_str("(async () => {\n");
                        for (i, t) in tuple.types.iter().enumerate() {
                            self.src.push_str("    await ");
                            self.print_write_ty(t, &format!("{name}[{i}]"), writer);
                            self.src.push_str(";\n");
                        }
                        self.src.push_str("  })()");
                    }
                    TypeDefKind::Record(_)
                    | TypeDefKind::Enum(_)
                    | TypeDefKind::Flags(_)
                    | TypeDefKind::Variant(_) => {
                        let type_name = ty.name.as_ref().expect("type must have a name");
                        uwrite!(self.src, "write{}({name}, {writer})", to_js_type(type_name));
                    }
                    TypeDefKind::Handle(_) | TypeDefKind::Resource => {
                        uwrite!(self.src, "wrpc.writeBytes({name}, {writer})");
                    }
                    _ => {
                        self.src.push_str("undefined /* unsupported type */");
                    }
                }
            }
        }
    }

    pub fn start_append_submodule(&mut self, name: &WorldKey) -> (String, Vec<String>) {
        let snake = match name {
            WorldKey::Name(name) => to_js_ident(name),
            WorldKey::Interface(id) => {
                to_js_ident(self.resolve.interfaces[*id].name.as_ref().unwrap())
            }
        };
        let module_path = crate::compute_module_path(name, self.resolve, !self.in_import);
        (snake, module_path)
    }

    pub fn finish_append_submodule(&mut self, _snake: &str, module_path: Vec<String>) {
        let content: String = mem::take(&mut self.src).into();
        let deps = mem::take(&mut self.deps);

        // Build the module with imports at the top
        let mut module = String::new();
        for (name, path) in &deps.map {
            use std::fmt::Write;
            writeln!(module, r#"import * as {name} from "{path}";"#).unwrap();
        }
        if !deps.map.is_empty() {
            module.push('\n');
        }
        module.push_str(&content);

        if self.in_import {
            self.gen.import_modules.push((module, module_path));
        } else {
            self.gen.export_modules.push((module, module_path));
        }
    }

    pub fn finish(self) -> (String, Deps) {
        (self.src.into(), self.deps)
    }

    pub(super) fn generate_exports<'a>(
        &mut self,
        identifier: Identifier<'a>,
        funcs: impl Iterator<Item = &'a Function>,
    ) -> bool {
        let mut methods = vec![];
        let mut funcs_to_export = vec![];

        for func in funcs {
            if self.gen.skip.contains(&func.name) {
                continue;
            }
            funcs_to_export.push(func);
            let func_name = js_func_name(func);
            methods.push(func_name);
        }

        if methods.is_empty() {
            return false;
        }

        // Generate Handler interface as JSDoc
        self.src.push_str("/**\n");
        self.src.push_str(" * Handler interface for this wRPC interface.\n");
        self.src.push_str(" * @typedef {Object} Handler\n");
        for func in &funcs_to_export {
            let func_name = js_func_name(func);
            uwrite!(self.src, " * @property {{function(");
            for (idx, (name, ty)) in func.params.iter().enumerate() {
                if idx > 0 {
                    self.src.push_str(", ");
                }
                self.print_ty(ty);
                uwrite!(self.src, " {}", to_js_ident(name));
            }
            self.src.push_str("): Promise<");
            let results: Vec<_> = func.results.iter_types().collect();
            if results.is_empty() {
                self.src.push_str("void");
            } else if results.len() == 1 {
                self.print_ty(results[0]);
            } else {
                self.src.push_str("[");
                for (i, ty) in results.iter().enumerate() {
                    if i > 0 {
                        self.src.push_str(", ");
                    }
                    self.print_ty(ty);
                }
                self.src.push_str("]");
            }
            uwriteln!(self.src, ">}} {func_name}");
        }
        self.src.push_str(" */\n\n");

        // Get instance name
        let instance = match identifier {
            Identifier::Interface(id, name) => {
                let interface = &self.resolve.interfaces[id];
                let name = match name {
                    WorldKey::Name(s) => s.to_string(),
                    WorldKey::Interface(..) => interface
                        .name
                        .as_ref()
                        .expect("interface name missing")
                        .to_string(),
                };
                if let Some(package) = interface.package {
                    self.resolve.id_of_name(package, &name)
                } else {
                    name
                }
            }
            Identifier::World(world) => {
                let World {
                    ref name, package, ..
                } = self.resolve.worlds[world];
                if let Some(package) = package {
                    self.resolve.id_of_name(package, name)
                } else {
                    name.to_string()
                }
            }
        };

        // Generate serveInterface function
        self.deps.wrpc_core();
        self.src.push_str("/**\n");
        self.src.push_str(" * Serve this interface.\n");
        self.src.push_str(" * @param {import('@wrpc/core').Server} server\n");
        self.src.push_str(" * @param {Handler} handler\n");
        self.src.push_str(" * @returns {Promise<function(): Promise<void>>} Stop function\n");
        self.src.push_str(" */\n");
        self.src.push_str("export async function serveInterface(server, handler) {\n");
        self.src.push_str("  const stops = [];\n\n");

        for func in &funcs_to_export {
            let func_name = js_func_name(func);
            let rpc_name = rpc_func_name(func);

            uwriteln!(self.src, "  // Serve {func_name}");
            uwrite!(self.src, "  const stop_{func_name} = await server.serve(\"{instance}\", \"{rpc_name}\", ");
            self.src.push_str("async (w, r) => {\n");
            self.src.push_str("    try {\n");

            // Read parameters
            for (name, ty) in &func.params {
                let param_name = to_js_ident(name);
                uwrite!(self.src, "      const {param_name} = await ");
                self.print_read_ty(ty, "r");
                self.src.push_str(";\n");
            }

            // Call handler
            self.src.push_str("      const result = await handler.");
            self.src.push_str(&func_name);
            self.src.push_str("(");
            for (i, (name, _)) in func.params.iter().enumerate() {
                if i > 0 {
                    self.src.push_str(", ");
                }
                self.src.push_str(&to_js_ident(name));
            }
            self.src.push_str(");\n");

            // Write results
            let results: Vec<_> = func.results.iter_types().collect();
            if !results.is_empty() {
                self.src.push_str("      const buf = new wrpc.ByteBuffer();\n");
                if results.len() == 1 {
                    self.src.push_str("      await ");
                    self.print_write_ty(results[0], "result", "buf");
                    self.src.push_str(";\n");
                } else {
                    for (i, ty) in results.iter().enumerate() {
                        self.src.push_str("      await ");
                        self.print_write_ty(ty, &format!("result[{i}]"), "buf");
                        self.src.push_str(";\n");
                    }
                }
                self.src.push_str("      await w.write(buf.bytes());\n");
            }

            self.src.push_str("    } catch (err) {\n");
            uwriteln!(self.src, "      console.error('Error in {func_name} handler:', err);");
            self.src.push_str("    } finally {\n");
            self.src.push_str("      await r.close();\n");
            self.src.push_str("      await w.close();\n");
            self.src.push_str("    }\n");
            self.src.push_str("  }, []);\n");
            uwriteln!(self.src, "  stops.push(stop_{func_name});\n");
        }

        self.src.push_str("  return async () => {\n");
        self.src.push_str("    for (const stop of stops) {\n");
        self.src.push_str("      await stop();\n");
        self.src.push_str("    }\n");
        self.src.push_str("  };\n");
        self.src.push_str("}\n");

        true
    }

    pub fn generate_imports<'a>(
        &mut self,
        _identifier: Identifier<'a>,
        instance: &str,
        funcs: impl Iterator<Item = &'a Function>,
    ) {
        for func in funcs {
            if self.gen.skip.contains(&func.name) {
                continue;
            }

            let func_name = js_func_name(func);
            let rpc_name = rpc_func_name(func);

            // Generate JSDoc for the function
            self.src.push_str("/**\n");
            if let Some(docs) = &func.docs.contents {
                for line in docs.lines() {
                    uwriteln!(self.src, " * {line}");
                }
            }
            for (name, ty) in &func.params {
                uwrite!(self.src, " * @param {{");
                self.print_ty(ty);
                uwriteln!(self.src, "}} {} - parameter", to_js_ident(name));
            }
            self.src.push_str(" * @param {import('@wrpc/core').Invoker} wrpc_ - wRPC invoker\n");
            let results: Vec<_> = func.results.iter_types().collect();
            if results.is_empty() {
                self.src.push_str(" * @returns {Promise<void>}\n");
            } else if results.len() == 1 {
                uwrite!(self.src, " * @returns {{Promise<");
                self.print_ty(results[0]);
                self.src.push_str(">}}\n");
            } else {
                uwrite!(self.src, " * @returns {{Promise<[");
                for (idx, ty) in results.iter().enumerate() {
                    if idx > 0 {
                        self.src.push_str(", ");
                    }
                    self.print_ty(ty);
                }
                self.src.push_str("]>}}\n");
            }
            self.src.push_str(" */\n");

            // Function signature
            uwrite!(self.src, "export async function {func_name}(");
            for (i, (name, _)) in func.params.iter().enumerate() {
                if i > 0 {
                    self.src.push_str(", ");
                }
                self.src.push_str(&to_js_ident(name));
            }
            if !func.params.is_empty() {
                self.src.push_str(", ");
            }
            self.src.push_str("wrpc_) {\n");

            // Build payload
            self.deps.wrpc_core();
            self.src.push_str("  const buf = new wrpc.ByteBuffer();\n");
            for (name, ty) in &func.params {
                let param_name = to_js_ident(name);
                self.src.push_str("  await ");
                self.print_write_ty(ty, &param_name, "buf");
                self.src.push_str(";\n");
            }

            // Invoke
            uwriteln!(self.src, "  const [w, r] = await wrpc_.invoke(\"{instance}\", \"{rpc_name}\", buf.bytes(), []);");
            self.src.push_str("  try {\n");

            // Read results
            if results.is_empty() {
                self.src.push_str("    // No results\n");
            } else if results.len() == 1 {
                self.src.push_str("    const result = await ");
                self.print_read_ty(results[0], "r");
                self.src.push_str(";\n");
                self.src.push_str("    return result;\n");
            } else {
                self.src.push_str("    const result = [\n");
                for ty in results.iter() {
                    self.src.push_str("      await ");
                    self.print_read_ty(ty, "r");
                    self.src.push_str(",\n");
                }
                self.src.push_str("    ];\n");
                self.src.push_str("    return result;\n");
            }

            self.src.push_str("  } finally {\n");
            self.src.push_str("    await r.close();\n");
            self.src.push_str("    await w.close();\n");
            self.src.push_str("  }\n");
            self.src.push_str("}\n\n");
        }
    }
}
