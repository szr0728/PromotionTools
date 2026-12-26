export namespace main {
	
	export class AppInfo {
	    name: string;
	    version: string;
	    description: string;
	    runtime: string;
	    frameless: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AppInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.runtime = source["runtime"];
	        this.frameless = source["frameless"];
	    }
	}
	export class AppTheme {
	    theme: string;
	
	    static createFrom(source: any = {}) {
	        return new AppTheme(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.theme = source["theme"];
	    }
	}
	export class Module {
	    id: string;
	    name: string;
	    description: string;
	    category: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new Module(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.description = source["description"];
	        this.category = source["category"];
	        this.status = source["status"];
	    }
	}
	export class Category {
	    id: string;
	    name: string;
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new Category(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.note = source["note"];
	    }
	}
	export class Catalog {
	    categories: Category[];
	    modules: Module[];
	
	    static createFrom(source: any = {}) {
	        return new Catalog(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.categories = this.convertValues(source["categories"], Category);
	        this.modules = this.convertValues(source["modules"], Module);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class CopyResult {
	    copied: boolean;
	    length: number;
	
	    static createFrom(source: any = {}) {
	        return new CopyResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.copied = source["copied"];
	        this.length = source["length"];
	    }
	}
	export class CropRect {
	    x: number;
	    y: number;
	    w: number;
	    h: number;
	
	    static createFrom(source: any = {}) {
	        return new CropRect(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.w = source["w"];
	        this.h = source["h"];
	    }
	}
	export class FieldDef {
	    id: string;
	    segment: string;
	    group: string;
	    label: string;
	    kind: string;
	    hint?: string;
	    unit?: string;
	    value: string;
	    nameField?: string;
	
	    static createFrom(source: any = {}) {
	        return new FieldDef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.segment = source["segment"];
	        this.group = source["group"];
	        this.label = source["label"];
	        this.kind = source["kind"];
	        this.hint = source["hint"];
	        this.unit = source["unit"];
	        this.value = source["value"];
	        this.nameField = source["nameField"];
	    }
	}
	export class FieldGroup {
	    name: string;
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new FieldGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.note = source["note"];
	    }
	}
	export class ImageLogoSettings {
	    logo: string;
	    customLogo: string;
	    sizePercent: number;
	    x: number;
	    y: number;
	    crop: CropRect;
	    cropAspect: string;
	    format: string;
	    quality: number;
	    outputDir: string;
	
	    static createFrom(source: any = {}) {
	        return new ImageLogoSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.logo = source["logo"];
	        this.customLogo = source["customLogo"];
	        this.sizePercent = source["sizePercent"];
	        this.x = source["x"];
	        this.y = source["y"];
	        this.crop = this.convertValues(source["crop"], CropRect);
	        this.cropAspect = source["cropAspect"];
	        this.format = source["format"];
	        this.quality = source["quality"];
	        this.outputDir = source["outputDir"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ImageWatermarkSettings {
	    enabled: boolean;
	    text: string;
	    fontSize: number;
	    gapX: number;
	    gapY: number;
	    opacity: number;
	    angle: number;
	    color: string;
	    format: string;
	    quality: number;
	    outputDir: string;
	
	    static createFrom(source: any = {}) {
	        return new ImageWatermarkSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.text = source["text"];
	        this.fontSize = source["fontSize"];
	        this.gapX = source["gapX"];
	        this.gapY = source["gapY"];
	        this.opacity = source["opacity"];
	        this.angle = source["angle"];
	        this.color = source["color"];
	        this.format = source["format"];
	        this.quality = source["quality"];
	        this.outputDir = source["outputDir"];
	    }
	}
	export class Segment {
	    id: string;
	    label: string;
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new Segment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.note = source["note"];
	    }
	}
	export class SuffixState {
	    fields: FieldDef[];
	    groups: FieldGroup[];
	    segments: Segment[];
	    order: string[];
	
	    static createFrom(source: any = {}) {
	        return new SuffixState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fields = this.convertValues(source["fields"], FieldDef);
	        this.groups = this.convertValues(source["groups"], FieldGroup);
	        this.segments = this.convertValues(source["segments"], Segment);
	        this.order = source["order"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ImportResult {
	    imported: boolean;
	    state: SuffixState;
	
	    static createFrom(source: any = {}) {
	        return new ImportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.imported = source["imported"];
	        this.state = this.convertValues(source["state"], SuffixState);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class PDFWatermark {
	    enabled: boolean;
	    text: string;
	    fontSize: number;
	    gap: number;
	    opacity: number;
	    color: string;
	    angle: number;
	
	    static createFrom(source: any = {}) {
	        return new PDFWatermark(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.text = source["text"];
	        this.fontSize = source["fontSize"];
	        this.gap = source["gap"];
	        this.opacity = source["opacity"];
	        this.color = source["color"];
	        this.angle = source["angle"];
	    }
	}
	export class PDFToolSettings {
	    watermark: PDFWatermark;
	    format: string;
	    quality: number;
	    mode: string;
	    width: number;
	    outputDir: string;
	
	    static createFrom(source: any = {}) {
	        return new PDFToolSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.watermark = this.convertValues(source["watermark"], PDFWatermark);
	        this.format = source["format"];
	        this.quality = source["quality"];
	        this.mode = source["mode"];
	        this.width = source["width"];
	        this.outputDir = source["outputDir"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class PickedImage {
	    path: string;
	    name: string;
	    size: number;
	    data: string;
	
	    static createFrom(source: any = {}) {
	        return new PickedImage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.size = source["size"];
	        this.data = source["data"];
	    }
	}
	export class PickedPDF {
	    path: string;
	    name: string;
	    size: number;
	    url: string;
	
	    static createFrom(source: any = {}) {
	        return new PickedPDF(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.size = source["size"];
	        this.url = source["url"];
	    }
	}
	export class RenderedImage {
	    path: string;
	    name: string;
	    dir: string;
	    width: number;
	    height: number;
	    bytes: number;
	
	    static createFrom(source: any = {}) {
	        return new RenderedImage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.dir = source["dir"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.bytes = source["bytes"];
	    }
	}
	
	export class SuffixSettings {
	    fields: Record<string, string>;
	    order: string[];
	
	    static createFrom(source: any = {}) {
	        return new SuffixSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fields = source["fields"];
	        this.order = source["order"];
	    }
	}

}

