import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CopyObjectCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';

function buildClientConfig(options = {}) {
  const region = options.region || process.env.AWS_REGION || process.env.S3_REGION || 'us-east-1';
  const accessKeyId = options.accessKeyId || process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = options.secretAccessKey || process.env.AWS_SECRET_ACCESS_KEY;
  const credentials = (accessKeyId && secretAccessKey) ? { accessKeyId, secretAccessKey } : undefined;
  return { region, credentials };
}

class S3Compat {
  constructor(options = {}) {
    const cfg = buildClientConfig(options);
    this._region = cfg.region;
    this._client = new S3Client(cfg);
  }

  putObject(params = {}) {
    return {
      promise: async () => this._client.send(new PutObjectCommand(params)),
    };
  }

  deleteObject(params = {}) {
    return {
      promise: async () => this._client.send(new DeleteObjectCommand(params)),
    };
  }

  headObject(params = {}) {
    return {
      promise: async () => this._client.send(new HeadObjectCommand(params)),
    };
  }

  copyObject(params = {}) {
    return {
      promise: async () => this._client.send(new CopyObjectCommand(params)),
    };
  }

  upload(params = {}) {
    return {
      promise: async () => {
        const uploader = new Upload({
          client: this._client,
          params,
        });
        const out = await uploader.done();
        const bucket = params?.Bucket;
        const key = params?.Key;
        const location = out?.Location || (bucket && key ? `https://${bucket}.s3.${this._region}.amazonaws.com/${key}` : undefined);
        return {
          ...out,
          Bucket: out?.Bucket || bucket,
          Key: out?.Key || key,
          Location: location,
        };
      },
    };
  }

  createPresignedPost(params = {}, cb) {
    const key = params?.Key || params?.Fields?.key;
    const promise = createPresignedPost(this._client, {
      Bucket: params?.Bucket,
      Key: key,
      Conditions: params?.Conditions,
      Fields: params?.Fields,
      Expires: params?.Expires,
    }).then((res) => ({
      url: res?.url,
      fields: res?.fields || {},
    }));

    if (typeof cb === 'function') {
      promise.then((data) => cb(null, data)).catch((err) => cb(err));
      return;
    }
    return promise;
  }
}

const AWS = {
  S3: S3Compat,
};

export default AWS;
