/* @ts-self-types="./cadkit_wasm.d.ts" */

/**
 * A parsed drawing in wasm memory. Call `free()` when done: the memory is not reclaimed by
 * the JS garbage collector before that (and the module's memory never shrinks).
 */
class CadDocument {
    static __wrap(ptr) {
        const obj = Object.create(CadDocument.prototype);
        obj.__wbg_ptr = ptr;
        CadDocumentFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        CadDocumentFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_caddocument_free(ptr, 0);
    }
    /**
     * Model-space bounding box `{min: [x, y, z], max: [x, y, z]}` of `model` (visible layers,
     * as `toSvg` frames it), or of everything drawn for the entity at `path` (every layer;
     * for an insert all its array cells); `null` when there is no geometry.
     * @param {number} model
     * @param {EntityPath | null} [path]
     * @returns {BoundingBox | null}
     */
    bbox(model, path) {
        const ret = wasm.caddocument_bbox(this.__wbg_ptr, model, isLikeNone(path) ? 0 : addToExternrefTable0(path));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The block definition named `name` in the document schema's `Block` shape, or `null`.
     * @param {string} name
     * @returns {Block | null}
     */
    block(name) {
        const ret = wasm.caddocument_block(this.__wbg_ptr, name);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Block definitions without their entities:
     * `{name, id, entities, basePoint, description, isXref, xrefPath}` where `entities` is
     * the number of entities in the block.
     * @returns {BlockSummary[]}
     */
    blocks() {
        const ret = wasm.caddocument_blocks(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * A deep copy of this document (a second document in wasm memory, about as large as this
     * one). Free both.
     * @returns {CadDocument}
     */
    clone() {
        const ret = wasm.caddocument_clone(this.__wbg_ptr);
        return CadDocument.__wrap(ret);
    }
    /**
     * Converts coordinates, block definitions, linetype dash lengths and fixed text heights in
     * place to `unit` (`"mm"`, `"meter"`, `"ft"`, ...), returning the scale factor applied.
     * Changes this document.
     * @param {string} unit
     * @returns {number}
     */
    convertUnits(unit) {
        const ret = wasm.caddocument_convertUnits(this.__wbg_ptr, unit);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return ret[0];
    }
    /**
     * One page of the top-level entities of `model`. Options (`EntityPageOptions`):
     * `offset` (default 0) and `limit` (default 1,000, at most 100,000) count entities that
     * pass the filters `layers` (own layer name; the default layer is `"0"`) and `kinds`
     * (JSON `type` tags); `maxOutputBytes` (default 16 MiB, at most 256 MiB) bounds the JSON
     * size of the page. Returns `{total, offset, next, entities: [{index, entity}]}`: `total`
     * counts the matching entities, `index` is the entity's index in the model, `next` is the
     * offset of the next page or `null`. A single entity larger than `maxOutputBytes` throws
     * `limit_exceeded`.
     * @param {number} model
     * @param {EntityPageOptions | string | null} [options]
     * @returns {EntityPage}
     */
    entities(model, options) {
        const ret = wasm.caddocument_entities(this.__wbg_ptr, model, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Number of top-level entities of `model` (group children and block contents not counted).
     * @param {number} model
     * @returns {number}
     */
    entityCount(model) {
        const ret = wasm.caddocument_entityCount(this.__wbg_ptr, model);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return ret[0] >>> 0;
    }
    /**
     * The entity at `path` in `model` (an index of the model's entity list, or an array of
     * indices that steps into group children and into the block of an insert, as `pick()`
     * returns it), in the document schema's `Entity` shape; `null` when the path does not
     * exist. An insert is returned as the insert, not its block's content.
     * @param {number} model
     * @param {EntityPath} path
     * @returns {Entity | null}
     */
    entity(model, path) {
        const ret = wasm.caddocument_entity(this.__wbg_ptr, model, path);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Replaces block references (inserts, and dimensions with a block) in every model by the
     * block's entities in model space. Changes this document. Options (`ExplodeOptions`):
     * `maxDepth` (nesting expanded, default 32, at most 64) and `maxEntities` (entities the
     * expansion may add, default 1,000,000, at most 3,000,000; an entity with many vertices
     * counts as one per 16 of them, so that the budget bounds memory).
     *
     * What the expansion would add is counted first: when it exceeds `maxEntities` the call
     * throws `limit_exceeded` (`limit: "maxEntities"`, `needed`: the count) and the document
     * is unchanged. Returns `{truncated, work, entities}`: `entities` counts the top-level
     * entities afterwards; `truncated` is `true` when the traversal's own work budget still cut
     * the expansion short (the inserts not reached stay inserts).
     * @param {ExplodeOptions | string | null} [options]
     * @returns {ExplodeResult}
     */
    explodeInserts(options) {
        const ret = wasm.caddocument_explodeInserts(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Reads CityGML 2.0 bytes straight into a `CadDocument`, optionally only `lod` (0 to 4).
     * `options` are read options as for `read`.
     * @param {BytesLike} bytes
     * @param {number | null} [lod]
     * @param {ReadOptions | string | null} [options]
     * @returns {CadDocument}
     */
    static fromCityGml(bytes, lod, options) {
        const ret = wasm.caddocument_fromCityGml(bytes, isLikeNone(lod) ? 0 : addToExternrefTable0(lod), isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return CadDocument.__wrap(ret[0]);
    }
    /**
     * Builds a document from its JSON text (the shape of `toJSON()`, docs/schema).
     * `options` set the limits as for `read` (`keepRaw` and `codepage` have no effect).
     * @param {string} text
     * @param {ReadOptions | string | null} [options]
     * @returns {CadDocument}
     */
    static fromJsonString(text, options) {
        const ret = wasm.caddocument_fromJsonString(text, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return CadDocument.__wrap(ret[0]);
    }
    /**
     * Summary: format, version, application, units, models with entity counts, layer, block
     * and warning counts.
     * @returns {DocumentInfo}
     */
    info() {
        const ret = wasm.caddocument_info(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Layers as `{name, color, visible, frozen, locked}`.
     * @returns {LayerInfo[]}
     */
    layers() {
        const ret = wasm.caddocument_layers(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The curves of one model as 2D or 3D line segments in flat buffers (see
     * `LineBufferOptions`). Returns a `LineBuffer`; call `free()` on it when done.
     * @param {LineBufferOptions | string | null} [options]
     * @returns {LineBuffer}
     */
    lineBuffer(options) {
        const ret = wasm.caddocument_lineBuffer(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return LineBuffer.__wrap(ret[0]);
    }
    /**
     * The models (model space, layouts, DGN models) without their entities:
     * `{index, name, id, kind, is3d, entities, props}` where `entities` is the number of
     * top-level entities.
     * @returns {ModelSummary[]}
     */
    models() {
        const ret = wasm.caddocument_models(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Deprecated: use `pick`. Picks like `pickEntity` with metadata capped before it is
     * copied. `options.maxOutputBytes` (required, at most 65,536) bounds the complete UTF-8
     * JSON result; `maxWork` (at most 5,000,000) the traversal. Exhaustion throws
     * `limit_exceeded`; `null` means no hit in a completed search. `index` is the walk's
     * visiting order, as in `pickEntity`.
     *
     * @deprecated Use `pick()`, whose result has entity paths.
     * @param {number} model
     * @param {number} wx
     * @param {number} wy
     * @param {number} tolerance
     * @param {BoundedPickOptions | string} options
     * @param {boolean | null} [include_hidden_layers]
     * @returns {BoundedPickedEntity | null}
     */
    pickEntityBounded(model, wx, wy, tolerance, options, include_hidden_layers) {
        const ret = wasm.caddocument_pickEntityBounded(this.__wbg_ptr, model, wx, wy, tolerance, options, isLikeNone(include_hidden_layers) ? 0 : addToExternrefTable0(include_hidden_layers));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Deprecated: use `pick`. Picks the closest visible entity in `model` within `tolerance`
     * world units of `(wx, wy)`, or `null`. `index` in the result is the hit's position in the
     * walk's visiting order (block contents and group children included), not an index of
     * `toJSON().models[model].entities`. Metadata (attributes, props) is copied in full.
     *
     * @deprecated Use `pick()`, whose result has entity paths.
     * @param {number} model
     * @param {number} wx
     * @param {number} wy
     * @param {number} tolerance
     * @param {boolean | null} [include_hidden_layers]
     * @param {PickOptions | string | null} [options]
     * @returns {PickedEntity | null}
     */
    pickEntity(model, wx, wy, tolerance, include_hidden_layers, options) {
        const ret = wasm.caddocument_pickEntity(this.__wbg_ptr, model, wx, wy, tolerance, isLikeNone(include_hidden_layers) ? 0 : addToExternrefTable0(include_hidden_layers), isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The entity of `model` closest to the world point `(x, y)` within `tolerance` world units,
     * or `null` when nothing is that close. Options (`PickRequest`): `tolerance` (required,
     * world units), `maxOutputBytes` (JSON size of the result, default and at most 65,536),
     * `maxWork` (traversal budget, default and at most 5,000,000), `includeHiddenLayers`,
     * `excludedLayers`, `excludedKinds`.
     *
     * The result (`PickHit`) has `path` (resolves with `entity(model, path)` to the entity
     * that was hit, a block part for geometry drawn from a block) and `modelPath` (the entity
     * of the model that owns it: the outermost insert for a block part, otherwise `path`),
     * the kind, layer and id of both, the owner's `block` name and `attributes`, the hit's
     * `color`, `text`, model-space `bbox` and `distance`. Metadata is capped as in
     * `pickEntityBounded` and `truncated` says so. An exhausted work or output budget throws
     * `limit_exceeded`; it never returns a partial search as success.
     * @param {number} model
     * @param {number} x
     * @param {number} y
     * @param {PickRequest | string} options
     * @returns {PickHit | null}
     */
    pick(model, x, y, options) {
        const ret = wasm.caddocument_pick(this.__wbg_ptr, model, x, y, options);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * A new document: one model of this one prepared for `seed` (converted to the seed's
     * master units and dimension, inserts exploded, symbology normalized for DGN V8), as
     * `toDgn` writes it with `prepare`. Options (`DgnPrepareOptions`): `modelIndex`,
     * `dimensionPolicy`, `explodeInserts`, `convertUnits`, `normalizeForDgn`, `codepage`
     * (of the seed) and the limit keys. Unknown option keys are errors. Free the result.
     * @param {BytesLike} seed
     * @param {DgnPrepareOptions | string | null} [options]
     * @returns {CadDocument}
     */
    prepareForDgn(seed, options) {
        const ret = wasm.caddocument_prepareForDgn(this.__wbg_ptr, seed, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return CadDocument.__wrap(ret[0]);
    }
    /**
     * Removes block, layer (except `"0"`), linetype and text style definitions that nothing
     * refers to. Changes this document. Returns the counts removed
     * `{blocks, layers, linetypes, textStyles}`.
     * @returns {PurgeResult}
     */
    purgeUnused() {
        const ret = wasm.caddocument_purgeUnused(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Keeps only model entities whose JSON `type` tag is in `kinds` (`"line"`, `"m_text"`,
     * ...). A group whose kind is not listed keeps the children that pass and is removed when
     * none does. Block definitions are not changed. Changes this document. Returns
     * `{layers: 0, entities}` with the number of entities removed.
     * @param {EntityKindName[]} kinds
     * @returns {RetainResult}
     */
    retainKinds(kinds) {
        const ret = wasm.caddocument_retainKinds(this.__wbg_ptr, kinds);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Keeps only the layers named in `names` and the model entities on them (own layer; the
     * default layer is `"0"`). Changes this document. Returns `{layers, entities}`: how many
     * layer definitions and model entities (group children included) were removed.
     * @param {string[]} names
     * @returns {RetainResult}
     */
    retainLayers(names) {
        const ret = wasm.caddocument_retainLayers(this.__wbg_ptr, names);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Counts of `model` (or of every model and block definition when `model` is omitted):
     * `entities` (top-level), `nested` (group children at any depth), `blockEntities`,
     * `kinds` (per JSON `type` tag, nested ones included), `unknownTypes` (source type names
     * of `unknown` entities) and `layers` (entities per own layer name).
     * @param {number | null} [model]
     * @returns {DocumentStats}
     */
    stats(model) {
        const ret = wasm.caddocument_stats(this.__wbg_ptr, isLikeNone(model) ? 0 : addToExternrefTable0(model));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The faces of one model as triangles, with face outlines and wires as segments, in flat
     * buffers relative to an f64 origin (see `SurfaceMeshOptions` and docs/wasm.md for the
     * layout). Returns a `SurfaceMesh`; call `free()` on it when done.
     * @param {SurfaceMeshOptions | string | null} [options]
     * @returns {SurfaceMesh}
     */
    surfaceMesh(options) {
        const ret = wasm.caddocument_surfaceMesh(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return SurfaceMesh.__wrap(ret[0]);
    }
    /**
     * Like `toCityGmlBuildings`, returning `{document, report}` with the buildings as a
     * native `CityGmlDocument` (not validated; call its `validate()`). Free the document.
     * @param {CityGmlBuildingOptions | string} options
     * @returns {CityGmlBuildingsDocumentResult}
     */
    toCityGmlBuildingsDocument(options) {
        const ret = wasm.caddocument_toCityGmlBuildingsDocument(this.__wbg_ptr, options);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * CityGML 2.0 `bldg:Building`s built from the faces of one model, as `{xml, report}`
     * (`xml`: UTF-8 bytes, checked with geometry validation before they are returned).
     * Options (`CityGmlBuildingOptions`): `srsName` and `lod` (2 to 4) are required;
     * `model`, `grouping`, `wallMinTiltDegrees`, `horizontalMaxTiltDegrees`,
     * `groundTolerance`, `weldTolerance`, `maxWork`, `closedPolylinesAsSurfaces`,
     * `planarityTolerance`, `maxPlanarityDeviation` and the limit keys. Unknown option keys
     * are errors. Faces are classified by tilt only: these are local geometric rules, not a
     * check against any registry's acceptance criteria.
     * @param {CityGmlBuildingOptions | string} options
     * @returns {CityGmlBuildingsResult}
     */
    toCityGmlBuildings(options) {
        const ret = wasm.caddocument_toCityGmlBuildings(this.__wbg_ptr, options);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Like `toCityGml`, returning `{xml, report}` as an object. With `metadataOnly` false an
     * entity without CityGML geometry is an `unsupported` error; with true it is kept as JSON
     * metadata and listed in `report.issues`. `options` as for `toCityGml`.
     * @param {string} srs_name
     * @param {number} lod
     * @param {boolean | null} [metadata_only]
     * @param {CityGmlExportOptions | string | null} [options]
     * @returns {CityGmlReportResult}
     */
    toCityGmlReport(srs_name, lod, metadata_only, options) {
        const ret = wasm.caddocument_toCityGmlReport(this.__wbg_ptr, srs_name, lod, isLikeNone(metadata_only) ? 0 : addToExternrefTable0(metadata_only), isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The result of `toCityGmlReport` as JSON text.
     *
     * @deprecated Use `toCityGmlReport()`, which returns an object.
     * @param {string} srs_name
     * @param {number} lod
     * @param {boolean | null} [metadata_only]
     * @returns {string}
     */
    toCityGmlWithReport(srs_name, lod, metadata_only) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.caddocument_toCityGmlWithReport(this.__wbg_ptr, srs_name, lod, isLikeNone(metadata_only) ? 0 : addToExternrefTable0(metadata_only));
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Writes generic CityGML 2.0 objects (UTF-8 XML bytes) with the CRS name `srsName` of the
     * existing coordinates and `lod` (0 to 4). No reprojection and no axis swap are done.
     * Options (`CityGmlExportOptions`): `closedPolylinesAsSurfaces`, `planarityTolerance`,
     * `maxPlanarityDeviation` and the limit keys.
     * @param {string} srs_name
     * @param {number} lod
     * @param {CityGmlExportOptions | string | null} [options]
     * @returns {Uint8Array}
     */
    toCityGml(srs_name, lod, options) {
        const ret = wasm.caddocument_toCityGml(this.__wbg_ptr, srs_name, lod, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Like `toDgn`, returning `{bytes, modelIndex, warnings}`: the source model written and
     * one warning `{code, message, offset, object}` per model left out
     * (`dgn.model_not_written`, `object`: its index), per dimension change
     * (`dgn.model_dimension_changed`) and for estimated text lengths
     * (`dgn.text_length_estimated`). Unknown option keys are errors.
     * @param {BytesLike} seed
     * @param {DgnWriteOptions | string | null} [options]
     * @returns {DgnWriteResult}
     */
    toDgnWithReport(seed, options) {
        const ret = wasm.caddocument_toDgnWithReport(this.__wbg_ptr, seed, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Writes one model as DGN V8 bytes into a copy of `seed` (a single-model DGN V8 file).
     * Options (`DgnWriteOptions`): `clearSeedModel`, `codepage`, `timestampMs`,
     * `planarityTolerance`, `preserveSeedRasters`, `preserveSeedControls`, `modelIndex`,
     * `dimensionPolicy`, `estimateTextLength`, `prepare` and the limit keys. Without
     * `modelIndex` the only model is written, or the only design model beside paper layouts.
     * @param {BytesLike} seed
     * @param {DgnWriteOptions | string | null} [options]
     * @returns {Uint8Array}
     */
    toDgn(seed, options) {
        const ret = wasm.caddocument_toDgn(this.__wbg_ptr, seed, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Like `toDxfBytes`, returning `{bytes, warnings}` (see `toDxfWithReport`).
     * @param {DxfVersionName | null} [version]
     * @param {string | null} [codepage]
     * @returns {DxfBytesResult}
     */
    toDxfBytesWithReport(version, codepage) {
        const ret = wasm.caddocument_toDxfBytesWithReport(this.__wbg_ptr, isLikeNone(version) ? 0 : addToExternrefTable0(version), isLikeNone(codepage) ? 0 : addToExternrefTable0(codepage));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Writes the drawing as DXF bytes; `codepage` (such as `"windows-1254"` or `"DOS857"`)
     * selects a legacy 8-bit encoding for versions before R2007.
     * @param {DxfVersionName | null} [version]
     * @param {string | null} [codepage]
     * @returns {Uint8Array}
     */
    toDxfBytes(version, codepage) {
        const ret = wasm.caddocument_toDxfBytes(this.__wbg_ptr, isLikeNone(version) ? 0 : addToExternrefTable0(version), isLikeNone(codepage) ? 0 : addToExternrefTable0(codepage));
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Like `toDxf`, returning `{text, warnings}`: one warning (`{code, message, offset}`) for
     * everything that was not written, such as entities DXF has no record for.
     * @param {DxfVersionName | null} [version]
     * @returns {DxfTextResult}
     */
    toDxfWithReport(version) {
        const ret = wasm.caddocument_toDxfWithReport(this.__wbg_ptr, isLikeNone(version) ? 0 : addToExternrefTable0(version));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Writes the drawing as DXF text. `version`: `"r12"`, `"r2000"`, `"r2004"`, `"r2007"`,
     * `"r2010"`, `"r2013"` or `"r2018"` (default). What DXF cannot represent is left out
     * silently; `toDxfWithReport` lists it.
     * @param {DxfVersionName | null} [version]
     * @returns {string}
     */
    toDxf(version) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.caddocument_toDxf(this.__wbg_ptr, isLikeNone(version) ? 0 : addToExternrefTable0(version));
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * The whole document as a JS object (so `JSON.stringify(doc)` works). For large drawings
     * prefer `entities()`, `entity()` and `stats()`, which copy only what is asked for.
     * @returns {DocumentJson}
     */
    toJSON() {
        const ret = wasm.caddocument_toJSON(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The whole document as JSON text; `pretty` indents it.
     * @param {boolean | null} [pretty]
     * @returns {string}
     */
    toJsonString(pretty) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.caddocument_toJsonString(this.__wbg_ptr, isLikeNone(pretty) ? 0 : addToExternrefTable0(pretty));
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Renders a complete SVG within a required UTF-8 byte budget (`maxOutputBytes`, 1 to
     * 2^32 - 1, all markup included) and an optional traversal budget (`maxWork`). Throws
     * `limit_exceeded` instead of returning a partial drawing.
     * @param {BoundedSvgOptions | string} options
     * @returns {string}
     */
    toSvgBounded(options) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.caddocument_toSvgBounded(this.__wbg_ptr, options);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Renders one model as SVG. Options (`SvgOptions`): `model`, `widthPx`, `strokePx`,
     * `background` (CSS color; `null` or `"none"` for transparent), `text`, `images`,
     * `expandBlocks`, `includeHiddenLayers`, and for viewers `origin` (coordinates relative
     * to a point, drawing units), `entityRefs` (`data-e` entity paths), `pointPx`,
     * `capHeightRatio`, `fontFamily`, `hatchNativeSpacing` and `layoutViewports`. Very large
     * drawings are cut at an internal body size with a marker; use `toSvgBounded` for
     * untrusted input.
     * @param {SvgOptions | string | null} [options]
     * @returns {string}
     */
    toSvg(options) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.caddocument_toSvg(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Applies an affine transform in place to the entities of the design models (block
     * definitions stay in block coordinates; inserts absorb the transform). Changes this
     * document. `spec` (`TransformSpec`) is a row-major matrix (12 numbers or 3 rows of 4;
     * 16 numbers or 4 rows of 4 with a last row of `0, 0, 0, 1`), `{matrix}`, or parts applied
     * in the order scale, rotation, translation: `{scale: s | [sx, sy, sz], rotateZ: radians,
     * translate: [x, y] | [x, y, z], origin: [x, y] | [x, y, z]}` (`origin` is the fixed point
     * of scale and rotation). A singular or non-finite matrix is a `bad_argument` error.
     * @param {TransformSpec | string} spec
     */
    transform(spec) {
        const ret = wasm.caddocument_transform(this.__wbg_ptr, spec);
        if (ret[1]) {
            throw takeFromExternrefTable0(ret[0]);
        }
    }
    /**
     * The viewport entities of `model` (usually a paper-space layout), group children
     * included, as `[{path, entity}]`.
     * @param {number} model
     * @returns {ViewportItem[]}
     */
    viewports(model) {
        const ret = wasm.caddocument_viewports(this.__wbg_ptr, model);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Warnings recorded while reading, as `{code, message, offset}`.
     * @returns {WarningInfo[]}
     */
    warnings() {
        const ret = wasm.caddocument_warnings(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
}
if (Symbol.dispose) CadDocument.prototype[Symbol.dispose] = CadDocument.prototype.free;
exports.CadDocument = CadDocument;

/**
 * Native CityGML 2.0 document that keeps the object graph, ids, references and XML
 * extensions. Call `free()` when done.
 */
class CityGmlDocument {
    static __wrap(ptr) {
        const obj = Object.create(CityGmlDocument.prototype);
        obj.__wbg_ptr = ptr;
        CityGmlDocumentFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        CityGmlDocumentFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_citygmldocument_free(ptr, 0);
    }
    /**
     * Builds and validates a native document from its JSON text (`toJsonString()`).
     * @param {string} text
     * @returns {CityGmlDocument}
     */
    static fromJsonString(text) {
        const ret = wasm.citygmldocument_fromJsonString(text);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return CityGmlDocument.__wrap(ret[0]);
    }
    /**
     * Polygon and solid-shell geometry issues after structural validation, each with the
     * `gml:id`s that locate it: `[{offset, code, message, element, id, objectId,
     * buildingId}]` (`GmlGeometryIssue`). `options` as for `validate` (`geometry` has no
     * effect). The ids come from the file and may encode client data.
     * @param {GmlValidationOptions | string | null} [options]
     * @returns {GmlGeometryIssue[]}
     */
    geometryIssues(options) {
        const ret = wasm.citygmldocument_geometryIssues(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * `preflightTkgm` with `id` and `building_id` (the `gml:id`s of the element and of its
     * building) on every issue, so a caller can point at the object. These ids come from the
     * file and may encode client data (parcel or registry numbers): keep such reports with
     * the file's owner. Local checks only; `acceptance_verified` is always `false`.
     * @param {TkgmProfile} profile
     * @returns {TkgmReport}
     */
    preflightTkgmLocated(profile) {
        const ret = wasm.citygmldocument_preflightTkgmLocated(this.__wbg_ptr, profile);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Local TKGM structural checks for `profile` (`"city-model-tender"` or
     * `"digital-building-registration"`). Never establishes official acceptance
     * (`acceptance_verified` is always `false`).
     * @param {TkgmProfile} profile
     * @returns {TkgmReport}
     */
    preflightTkgm(profile) {
        const ret = wasm.citygmldocument_preflightTkgm(this.__wbg_ptr, profile);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Projects the native geometry into a new `CadDocument`, optionally only `lod` (0 to 4).
     * @param {number | null} [lod]
     * @returns {CadDocument}
     */
    toDocument(lod) {
        const ret = wasm.citygmldocument_toDocument(this.__wbg_ptr, isLikeNone(lod) ? 0 : addToExternrefTable0(lod));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return CadDocument.__wrap(ret[0]);
    }
    /**
     * CityGML 2.0 XML as UTF-8 bytes. `options` (`GmlValidationOptions`) control the checks
     * run before writing.
     * @param {GmlValidationOptions | string | null} [options]
     * @returns {Uint8Array}
     */
    toGml(options) {
        const ret = wasm.citygmldocument_toGml(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * The lossless native model as editable JSON text.
     * @returns {string}
     */
    toJsonString() {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.citygmldocument_toJsonString(this.__wbg_ptr);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Structural and geometric checks; returns counters (`GmlValidationReport`). Options as for
     * `toGml`.
     * @param {GmlValidationOptions | string | null} [options]
     * @returns {GmlValidationReport}
     */
    validate(options) {
        const ret = wasm.citygmldocument_validate(this.__wbg_ptr, isLikeNone(options) ? 0 : addToExternrefTable0(options));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
}
if (Symbol.dispose) CityGmlDocument.prototype[Symbol.dispose] = CityGmlDocument.prototype.free;
exports.CityGmlDocument = CityGmlDocument;

/**
 * Owned buffers of `CadDocument.lineBuffer()`.
 */
class LineBuffer {
    static __wrap(ptr) {
        const obj = Object.create(LineBuffer.prototype);
        obj.__wbg_ptr = ptr;
        LineBufferFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        LineBufferFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_linebuffer_free(ptr, 0);
    }
    /**
     * `{origin, min, max, maxError}` as for `SurfaceMesh.bounds()` (z is 0 in 2D).
     * @returns {SceneBounds}
     */
    bounds() {
        const ret = wasm.linebuffer_bounds(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Bytes of wasm memory the buffers and the item table hold (approximate).
     * @returns {number}
     */
    byteLength() {
        const ret = wasm.linebuffer_byteLength(this.__wbg_ptr);
        return ret;
    }
    /**
     * Coordinates per end point: 2 (x, y) or 3 (x, y, z).
     * @returns {number}
     */
    components() {
        const ret = wasm.linebuffer_components(this.__wbg_ptr);
        return ret;
    }
    /**
     * Number of items.
     * @returns {number}
     */
    itemCount() {
        const ret = wasm.linebuffer_itemCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Item `index` as an object (`SceneItem`), or `null` past the end.
     * @param {number} index
     * @returns {SceneItem | null}
     */
    item(index) {
        const ret = wasm.linebuffer_item(this.__wbg_ptr, index);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The item table as columns (`SceneItemTable`).
     * @returns {SceneItemTable}
     */
    items() {
        const ret = wasm.linebuffer_items(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The layer table (triangle ranges are empty).
     * @returns {SceneLayerRange[]}
     */
    layers() {
        const ret = wasm.linebuffer_layers(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * What was drawn and left out (`LineBufferReport`).
     * @returns {LineBufferReport}
     */
    report() {
        const ret = wasm.linebuffer_report(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * sRGB of both end points of each segment, 6 bytes per segment (a copy).
     * @returns {Uint8Array}
     */
    segmentColors() {
        const ret = wasm.linebuffer_segmentColors(this.__wbg_ptr);
        return ret;
    }
    /**
     * Item of each segment (a copy).
     * @returns {Uint32Array}
     */
    segmentItems() {
        const ret = wasm.linebuffer_segmentItems(this.__wbg_ptr);
        return ret;
    }
    /**
     * Two end points per segment, `components()` f32 each, relative to the origin (a copy).
     * @returns {Float32Array}
     */
    segments() {
        const ret = wasm.linebuffer_segments(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) LineBuffer.prototype[Symbol.dispose] = LineBuffer.prototype.free;
exports.LineBuffer = LineBuffer;

/**
 * Owned buffers of `CadDocument.surfaceMesh()`.
 */
class SurfaceMesh {
    static __wrap(ptr) {
        const obj = Object.create(SurfaceMesh.prototype);
        obj.__wbg_ptr = ptr;
        SurfaceMeshFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        SurfaceMeshFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_surfacemesh_free(ptr, 0);
    }
    /**
     * `{origin, min, max, maxError}`: the f64 origin in drawing units, the box around all
     * positions relative to it, and the largest error of a stored coordinate (drawing units).
     * @returns {SceneBounds}
     */
    bounds() {
        const ret = wasm.surfacemesh_bounds(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Bytes of wasm memory the buffers and the item table hold (approximate: allocator
     * overhead is not counted).
     * @returns {number}
     */
    byteLength() {
        const ret = wasm.surfacemesh_byteLength(this.__wbg_ptr);
        return ret;
    }
    /**
     * sRGB per vertex, 3 bytes (a copy).
     * @returns {Uint8Array}
     */
    colors() {
        const ret = wasm.surfacemesh_colors(this.__wbg_ptr);
        return ret;
    }
    /**
     * Three vertex indices per triangle, counter-clockwise about the face normal (a copy).
     * @returns {Uint32Array}
     */
    indices() {
        const ret = wasm.surfacemesh_indices(this.__wbg_ptr);
        return ret;
    }
    /**
     * Number of items.
     * @returns {number}
     */
    itemCount() {
        const ret = wasm.surfacemesh_itemCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Item `index` as an object (`SceneItem`), or `null` past the end.
     * @param {number} index
     * @returns {SceneItem | null}
     */
    item(index) {
        const ret = wasm.surfacemesh_item(this.__wbg_ptr, index);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The item table as columns (`SceneItemTable`): typed arrays of one value per item and
     * the pool of their entity paths.
     * @returns {SceneItemTable}
     */
    items() {
        const ret = wasm.surfacemesh_items(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The layer table: `[{name, firstTriangle, triangleCount, firstSegment, segmentCount}]`;
     * triangles and segments of one layer are contiguous.
     * @returns {SceneLayerRange[]}
     */
    layers() {
        const ret = wasm.surfacemesh_layers(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Unit face normal per vertex (a copy).
     * @returns {Float32Array}
     */
    normals() {
        const ret = wasm.surfacemesh_normals(this.__wbg_ptr);
        return ret;
    }
    /**
     * The nearest triangle hit by the ray `origin + t * direction` (`t > 0`, both faces
     * count), ignoring the layers whose indices (into `layers()`) are in `hiddenLayers`.
     * `origin` is relative to `bounds().origin`, like the positions. Returns
     * `{triangle, item, distance}` or `null`; `distance` is in drawing units when
     * `direction` has unit length.
     * @param {Vector3} origin
     * @param {Vector3} direction
     * @param {number[] | null} [hidden_layers]
     * @returns {RayHit | null}
     */
    pick(origin, direction, hidden_layers) {
        const ret = wasm.surfacemesh_pick(this.__wbg_ptr, origin, direction, isLikeNone(hidden_layers) ? 0 : addToExternrefTable0(hidden_layers));
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * x, y, z per vertex, relative to `bounds().origin`, drawing units (a copy).
     * @returns {Float32Array}
     */
    positions() {
        const ret = wasm.surfacemesh_positions(this.__wbg_ptr);
        return ret;
    }
    /**
     * What was drawn and left out (`SurfaceMeshReport`).
     * @returns {SurfaceMeshReport}
     */
    report() {
        const ret = wasm.surfacemesh_report(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * sRGB of both end points of each segment, 6 bytes per segment (a copy).
     * @returns {Uint8Array}
     */
    segmentColors() {
        const ret = wasm.surfacemesh_segmentColors(this.__wbg_ptr);
        return ret;
    }
    /**
     * Item of each segment (a copy).
     * @returns {Uint32Array}
     */
    segmentItems() {
        const ret = wasm.surfacemesh_segmentItems(this.__wbg_ptr);
        return ret;
    }
    /**
     * Two end points per segment, x, y, z each, relative to the origin (a copy).
     * @returns {Float32Array}
     */
    segments() {
        const ret = wasm.surfacemesh_segments(this.__wbg_ptr);
        return ret;
    }
    /**
     * Item (index into `items()`) of each triangle (a copy).
     * @returns {Uint32Array}
     */
    triangleItems() {
        const ret = wasm.surfacemesh_triangleItems(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) SurfaceMesh.prototype[Symbol.dispose] = SurfaceMesh.prototype.free;
exports.SurfaceMesh = SurfaceMesh;

/**
 * Detects the drawing format from the file header: `"dwg"`, `"dxf"`, `"dgn_v7"`,
 * `"dgn_v8"` or `"city_gml"`, or `undefined` when the bytes are not recognised.
 * @param {BytesLike} bytes
 * @returns {FormatName | undefined}
 */
function detect(bytes) {
    const ret = wasm.detect(bytes);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}
exports.detect = detect;

/**
 * Inspects a drawing header without decoding entities. `options` are read options (object or
 * JSON text, see `ReadOptions`). The result keeps the snake_case keys of the Rust `Summary`.
 * @param {BytesLike} bytes
 * @param {ReadOptions | string | null} [options]
 * @returns {Summary}
 */
function inspect(bytes, options) {
    const ret = wasm.inspect(bytes, isLikeNone(options) ? 0 : addToExternrefTable0(options));
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}
exports.inspect = inspect;

/**
 * Current size of this module's WebAssembly memory in bytes. The memory grows as documents
 * are read and never shrinks, even after `free()`; a host that sees it approach the 4 GiB
 * limit should recycle its worker (create a new module instance).
 * @returns {number}
 */
function memoryBytes() {
    const ret = wasm.memoryBytes();
    return ret;
}
exports.memoryBytes = memoryBytes;

/**
 * Reads a drawing (DWG, DXF, DGN V7/V8, CityGML 2.0) into a `CadDocument`.
 *
 * `bytes` is a `Uint8Array`, `ArrayBuffer`, other typed array or `DataView`. `options`
 * (object or JSON text, see `ReadOptions`) set `keepRaw`, `codepage`, `preset` and the
 * resource limits. Defaults: 512 MiB input, 1 GiB decompressed, 1,500,000 objects, depth 64.
 * @param {BytesLike} bytes
 * @param {ReadOptions | string | null} [options]
 * @returns {CadDocument}
 */
function read(bytes, options) {
    const ret = wasm.read(bytes, isLikeNone(options) ? 0 : addToExternrefTable0(options));
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return CadDocument.__wrap(ret[0]);
}
exports.read = read;

/**
 * Reads CityGML 2.0 bytes into a lossless native `CityGmlDocument`. `options` are read
 * options as for `read`.
 * @param {BytesLike} bytes
 * @param {ReadOptions | string | null} [options]
 * @returns {CityGmlDocument}
 */
function readCityGml(bytes, options) {
    const ret = wasm.readCityGml(bytes, isLikeNone(options) ? 0 : addToExternrefTable0(options));
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return CityGmlDocument.__wrap(ret[0]);
}
exports.readCityGml = readCityGml;

/**
 * Copies a DGN V8 seed without its model's drawing content and without the document
 * properties that name people or organisations. `options` (`DgnStripSeedOptions`) are
 * `keepControls`, `keepRasterTemplate`, `keepCellDefinitions`, `modelName`, `timestampMs`
 * and `application`; here an unknown key is a `bad_argument` error (as in earlier releases),
 * so a misspelt option cannot keep what it meant to remove. `readOptions` sets the read
 * limits as for `read`. Returns `{ seed, report }`. Names in the kept tables remain: the
 * result is not anonymous.
 * @param {BytesLike} seed
 * @param {DgnStripSeedOptions | string | null} [options]
 * @param {ReadOptions | string | null} [read_options]
 * @returns {StrippedDgnSeed}
 */
function stripDgnSeed(seed, options, read_options) {
    const ret = wasm.stripDgnSeed(seed, isLikeNone(options) ? 0 : addToExternrefTable0(options), isLikeNone(read_options) ? 0 : addToExternrefTable0(read_options));
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}
exports.stripDgnSeed = stripDgnSeed;
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_boolean_get_5b446f51afd21013: function(arg0) {
            const v = arg0;
            const ret = typeof(v) === 'boolean' ? v : undefined;
            return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
        },
        __wbg___wbindgen_is_function_1f9d30630b8b1d3d: function(arg0) {
            const ret = typeof(arg0) === 'function';
            return ret;
        },
        __wbg___wbindgen_is_null_e343b7d08827ba72: function(arg0) {
            const ret = arg0 === null;
            return ret;
        },
        __wbg___wbindgen_is_object_3c45d4f2dde4e749: function(arg0) {
            const val = arg0;
            const ret = typeof(val) === 'object' && val !== null;
            return ret;
        },
        __wbg___wbindgen_is_string_90b56bc79aad6f6c: function(arg0) {
            const ret = typeof(arg0) === 'string';
            return ret;
        },
        __wbg___wbindgen_is_undefined_8865fb403f8fe9d8: function(arg0) {
            const ret = arg0 === undefined;
            return ret;
        },
        __wbg___wbindgen_number_get_2e0e7dee9f701a71: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'number' ? obj : undefined;
            getDataViewMemory0().setFloat64(arg0 + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_string_get_0380ccaa2f57f0d9: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'string' ? obj : undefined;
            var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            var len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_41e9ee4f547fc59a: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_citygmldocument_new: function(arg0) {
            const ret = CityGmlDocument.__wrap(arg0);
            return ret;
        },
        __wbg_from_296ca31f8d0f1c52: function(arg0) {
            const ret = Array.from(arg0);
            return ret;
        },
        __wbg_getPrototypeOf_228a4abae6ef0509: function(arg0) {
            const ret = Object.getPrototypeOf(arg0);
            return ret;
        },
        __wbg_get_31af05bd4842a84f: function() { return handleError(function (arg0, arg1) {
            const ret = Reflect.get(arg0, arg1);
            return ret;
        }, arguments); },
        __wbg_get_unchecked_288889d017702237: function(arg0, arg1) {
            const ret = arg0[arg1 >>> 0];
            return ret;
        },
        __wbg_instanceof_ArrayBuffer_a99f175873e5d9b8: function(arg0) {
            let result;
            try {
                result = arg0 instanceof ArrayBuffer;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_DataView_4f9fea5468c31bdb: function(arg0) {
            let result;
            try {
                result = arg0 instanceof DataView;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_SharedArrayBuffer_6370d767dfea8938: function(arg0) {
            let result;
            try {
                result = arg0 instanceof SharedArrayBuffer;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_isArray_e15a2ff68ffdbef2: function(arg0) {
            const ret = Array.isArray(arg0);
            return ret;
        },
        __wbg_isView_87b70d94ddaa60d3: function(arg0) {
            const ret = ArrayBuffer.isView(arg0);
            return ret;
        },
        __wbg_keys_440be172f17c0265: function(arg0) {
            const ret = Object.keys(arg0);
            return ret;
        },
        __wbg_length_78dac82682e59660: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_length_7f3c00c40364105e: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_length_d4bdea10311bd9cf: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_new_1dbf7428bba60a42: function(arg0) {
            const ret = new Uint8Array(arg0);
            return ret;
        },
        __wbg_new_343a093a3c2ffb4e: function(arg0, arg1) {
            const ret = new Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_617a8cdb8bb1130e: function() {
            const ret = new Object();
            return ret;
        },
        __wbg_new_ee2291f50781bf1d: function() {
            const ret = new Array();
            return ret;
        },
        __wbg_new_from_slice_37a3c3a194266cb8: function(arg0, arg1) {
            const ret = new Uint32Array(getArrayU32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_9a868026ffa4208a: function(arg0, arg1) {
            const ret = new Uint8Array(getArrayU8FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_ca6ad97db1f4779a: function(arg0, arg1) {
            const ret = new Float32Array(getArrayF32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_with_byte_offset_and_length_2f5d7fc2a828b74d: function(arg0, arg1, arg2) {
            const ret = new Uint8Array(arg0, arg1 >>> 0, arg2 >>> 0);
            return ret;
        },
        __wbg_now_aa4ccb83129e9e55: function() {
            const ret = Date.now();
            return ret;
        },
        __wbg_parse_0fc53dead14b3b42: function() { return handleError(function (arg0, arg1) {
            const ret = JSON.parse(getStringFromWasm0(arg0, arg1));
            return ret;
        }, arguments); },
        __wbg_prototypesetcall_bc27214492979395: function(arg0, arg1, arg2) {
            Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
        },
        __wbg_push_2baf45db356cf468: function(arg0, arg1) {
            const ret = arg0.push(arg1);
            return ret;
        },
        __wbg_set_145a351398b48c65: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = Reflect.set(arg0, arg1, arg2);
            return ret;
        }, arguments); },
        __wbg_warn_79d38596c6c9a29f: function(arg0, arg1) {
            console.warn(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_generic_0000000000000001: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_generic_0000000000000002: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./cadkit_wasm_bg.js": import0,
    };
}

const CadDocumentFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_caddocument_free(ptr, 1));
const CityGmlDocumentFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_citygmldocument_free(ptr, 1));
const LineBufferFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_linebuffer_free(ptr, 1));
const SurfaceMeshFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_surfacemesh_free(ptr, 1));

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(idx, obj);
    return idx;
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    return decodeText(ptr >>> 0, len);
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
    }
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
function decodeText(ptr, len) {
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

const wasmPath = `${__dirname}/../web/cadkit_wasm_bg.wasm`;
const wasmBytes = require('fs').readFileSync(wasmPath);
const wasmModule = new WebAssembly.Module(wasmBytes);
let wasmInstance = new WebAssembly.Instance(wasmModule, __wbg_get_imports());
let wasm = wasmInstance.exports;
wasm.__wbindgen_start();
