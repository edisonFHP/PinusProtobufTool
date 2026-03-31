var compile = require('protobuf-jsonschema');
const fs = require('fs');
const path = require('path');
var _ = require('lodash');

class conver2Json {
    constructor(protoPath, outputPath = './output/newJson') {
        this.protoPath = protoPath;
        this.outputPath = outputPath;
        this.list = {};
        this.separator = '#';
    }

    getJson(file) {
        var all = compile(file);
        var json = JSON.stringify(all);
        //将json中的logic.xxxHandler.xxx替换为logic#xxxHandler#xxx
        const updatedJsonStr = json.replace(
            /"(?:(client\.)?logic\.([a-zA-Z0-9]+Handler\.[a-zA-Z0-9\.]+))"/g,
            (match, clientPrefix, group) => `"${clientPrefix || ''}logic#${group.replace(/\./g, '#')}"`
        );
        return updatedJsonStr;
    }

    generate() {
        const files = fs.existsSync(this.protoPath) ? fs.readdirSync(this.protoPath) : [];

        files.forEach(file => {
            const filePath = path.join(this.protoPath, file);
            const stat = fs.statSync(filePath);
            if (stat.isFile() && file.includes('.proto')) {
                this.parseFile(filePath);
            }
        });

        this.outPut();
    }

    outPut() {
        if (!fs.existsSync(this.outputPath)) {
            fs.mkdirSync(this.outputPath, {recursive: true});
        }

        const c2s = {};
        const s2c = {};
        const dict = [];

        for (const item of Object.values(this.list)) {
            // console.log(item)
            for (let [k, v] of Object.entries(item)) {
                if (k.startsWith('S2C')) {
                    s2c[k] = v;
                    dict.push(k);
                } else {
                    c2s[k] = v;
                }
            }
        }

        fs.writeFileSync(path.join(this.outputPath, '/serverProtos.json'), JSON.stringify(s2c, null, 2));

        let c2sStr = JSON.stringify(c2s, null, 2);
        c2sStr = c2sStr.replace(/#/g, '.');

        fs.writeFileSync(path.join(this.outputPath, '/clientProtos.json'), c2sStr);
        fs.writeFileSync(path.join(this.outputPath, '/dictionary.json'), JSON.stringify(dict, null, 2));

        console.log('ok');
    }

    parseFile(file) {
        const json = this.getJson(file);
        const data = JSON.parse(json);

        for (const [key, message] of Object.entries(data.definitions)) {
            if (key.includes('Handler') || key.includes('.S2C') || key.includes('.C2S')) {
                this.parse(message, key);
            }
        }
    }


    parse(data, parentKey = '') {
        if (Object.keys(data.properties).length === 0) {
            //结构体为空（无参数）
            this.setList(parentKey, {});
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
        let newKey = 'required';
        if (oData.repeated.includes(key)) {
            newKey = 'repeated';
        } else if (oData.optional.includes(key)) {
            newKey = 'optional';
        }

        data.type = data.primitive || data.title || data.items?.primitive || data.items?.title;
        if (data.type === 'bool') {
            data.type = 'int32';
        }
        newKey += ` ${data.type} ${key}`;

        const tmp = oData.tags[key];
        this.setList(`${parentKey}.${newKey}`, tmp);
    }

    parseArray(key, oData, data, parentKey) {
        if (data.type === 'array' && !data.items.properties) {
            this.parseNormal(key, oData, data, parentKey);
        } else {
            const title = data.items.title || key;
            this.parse(data.items, `${parentKey}.message ${title}`);
            this.parseNormal(key, oData, data, parentKey);
        }
    }

    isJson(str) {
        try {
            JSON.parse(str);
        } catch (e) {
            return false;
        }
        return true;
    }

    setList(key, value) {
        _.set(this.list, key, value);
    }
}

let aa = new conver2Json('./newProto');
aa.generate();
// console.log(aa.list)


