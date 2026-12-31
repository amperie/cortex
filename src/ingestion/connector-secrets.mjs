import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';

export function connectorSecrets(master,domain){
  const key=master&&createHash('sha256').update(domain+'\0').update(master).digest();
  function requireKey(){if(!key)throw Object.assign(Error('Configure the connector encryption key on the Cortex server.'),{code:503})}
  return {
    requireKey,
    seal(value,label){
      requireKey();
      const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(label));
      const bytes=Buffer.concat([c.update(value,'utf8'),c.final()]);
      return [iv,c.getAuthTag(),bytes].map(x=>x.toString('base64url')).join('.');
    },
    open(value,label){
      requireKey();
      const [iv,tag,bytes]=value.split('.').map(x=>Buffer.from(x,'base64url'));
      const d=createDecipheriv('aes-256-gcm',key,iv);d.setAAD(Buffer.from(label));d.setAuthTag(tag);
      return Buffer.concat([d.update(bytes),d.final()]).toString();
    }
  };
}
