var compile = require('protobuf-jsonschema');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
var _ = require('lodash');
const prettier = require('prettier');

class ToTsController {
    constructor(protoPath, outputPath = './output/ts') {
        this.protoPath = protoPath;
        this.outputPath = outputPath;
        this.list = {};
    }

    getJson(file) {
        var all = compile(file);
        var json = JSON.stringify(all);
        return json;
    }

    generate() {
        const files = fs.existsSync(this.protoPath) ? fs.readdirSync(this.protoPath) : [];

        for (const file of files) {
            const filePath = path.join(this.protoPath, file);
            const stat = fs.statSync(filePath);
            if (stat.isFile() && file.includes('.proto')) {
                this.parseFile(filePath);
            }
        }
        this.outPut();
    }

    parseFile(file) {
        const json = this.getJson(file);
        const data = JSON.parse(json);

        for (const [key, message] of Object.entries(data.definitions)) {
            if (key.includes('.S2C') || key.includes('.C2S')) {
                this.parse(message, key);
            }
        }
    }

    async outPut() {
        if (!fs.existsSync(this.outputPath)) {
            fs.mkdirSync(this.outputPath, {recursive: true});
        }

        const validFile = [];

        for (const [modelName, fields] of Object.entries(this.list)) {
            if (!modelName.includes('S2C') && !modelName.includes('C2S') && !modelName.includes('Tmp')) {
                continue;
            }

            const tmp = [];
            let heads = _.cloneDeep(fields);
            heads = heads.filter(field => {
                if (tmp.includes(field.baseType) || field.isNormalType) {
                    return false;
                } else {
                    const basePath = field.baseType.startsWith('Tmp') ? './' : '../';
                    field.path = basePath + field.baseType;
                    tmp.push(field.baseType);
                    return true;
                }
            });

            const template = await ejs.renderFile(
                path.join(__dirname, 'template', 'proto.ejs'),
                {modelName, fields, heads}
            );

            // 使用 prettier 格式化代码
            const formattedTemplate = await prettier.format(template, {
                parser: "typescript", // 指定解析器类型
                semi: true, // 结尾是否使用分号
                singleQuote: true, // 是否使用单引号
                tabWidth: 4, //缩进四个空格
            });


            validFile.push(modelName);
            fs.writeFileSync(path.join(this.outputPath, `${modelName}.ts`), formattedTemplate);
        }

        // Delete invalid files
        const files = fs.readdirSync(this.outputPath);
        for (const file of files) {
            const name = path.basename(file, '.ts');
            if (!validFile.includes(name)) {
                fs.unlinkSync(path.join(this.outputPath, file));
            }
        }

        console.log('ok');
    }

    parse(data, parentKey = '') {
        if (Object.keys(data.properties).length === 0) {
            this.list[data.title] = [];
        }
        for (const [key, property] of Object.entries(data.properties)) {
            if (property.type === 'object') {
                this.parse(property, `${parentKey}.message ${property.title}`);
                this.parseNormal(key, data, property, parentKey);
            } else if (property.type === 'array') {
                this.parseArray(key, data, property, parentKey);
            } else {
                this.parseNormal(key, data, property, parentKey);
            }
        }
    }

    parseNormal(key, oData, data, parentKey) {
        const normalTypes = ['boolean', 'number', 'string', 'enum', 'any', 'undefined'];
        const fields = [];

        for (const [key, prop] of Object.entries(oData.properties)) {
            let propType = '';
            let propDefault = '""';
            let isObject = false;
            let isArray = false;
            const isOptional = oData.optional.includes(key);
            const isRequired = oData.required.includes(key);
            const isRepeated = oData.repeated.includes(key);

            if (prop.jstype) {
                switch (prop.jstype) {
                    case 'number':
                        propType = 'number';
                        propDefault = 0;
                        break;
                    case 'string':
                        propType = 'string';
                        propDefault = '""';
                        break;
                    case 'boolean':
                        propType = 'boolean';
                        propDefault = 'false';
                        break;
                }
            } else {
                switch (prop.type) {
                    case 'object':
                        propType = prop.title;
                        propDefault = 'null';
                        isObject = true;
                        break;
                    case 'array':
                        propType = prop.items.title ? `${prop.items.title}[]` : `${prop.items.jstype}[]`;
                        propDefault = '[]';
                        isArray = true;
                        break;
                }
            }

            fields.push({
                name: key,
                baseType: propType.replace('[]', ''),
                type: propType,
                default: isOptional ? 'undefined' : propDefault,
                isObject,
                isArray,
                isOptional,
                isRequired,
                isRepeated,
                isNormalType: normalTypes.includes(propType.replace('[]', '')),
            });
        }

        this.list[oData.title] = fields;
    }

    parseArray(key, oData, data, parentKey) {
        if (data.type === 'array' && !data.items.properties) {
            this.parseNormal(key, oData, data, parentKey);
        } else {
            try {
                const title = data.items.title || key;
                this.parse(data.items, `${parentKey}.message ${title}`);
            } catch (err) {
                console.error('Error parsing array:', err);
            }
            this.parseNormal(key, oData, data, parentKey);
        }
    }
}

let aa = new ToTsController('./proto');
aa.generate();

