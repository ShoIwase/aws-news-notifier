jest.mock('../src/db', () => ({ pool: { query: jest.fn() } }));
jest.mock('../src/notifications', () => ({ sendPushNotifications: jest.fn() }));

import { extractServices } from '../src/rss';

describe('extractServices', () => {
  it('タイトルからサービスを検出する', () => {
    const result = extractServices(
      'AWS Lambda now supports Node.js 22',
      ''
    );
    expect(result).toContain('Lambda');
  });

  it('複数サービスを同時に検出する', () => {
    const result = extractServices(
      'Amazon S3 and CloudFront now support HTTP/3',
      ''
    );
    expect(result).toContain('S3');
    expect(result).toContain('CloudFront');
  });

  it('サマリーからも検出する', () => {
    const result = extractServices(
      'New feature announcement',
      'This update improves DynamoDB performance and RDS reliability'
    );
    expect(result).toContain('DynamoDB');
    expect(result).toContain('RDS');
  });

  it('大文字小文字を無視する', () => {
    const result = extractServices('lambda update', '');
    expect(result).toContain('Lambda');
  });

  it('無関係な記事は空配列を返す', () => {
    const result = extractServices(
      'New pricing update for enterprise customers',
      'We are updating our pricing model.'
    );
    expect(result).toEqual([]);
  });

  it('Bedrockを検出する', () => {
    const result = extractServices(
      'Amazon Bedrock adds support for Claude 4',
      ''
    );
    expect(result).toContain('Bedrock');
  });

  it('別の単語の一部には反応しない', () => {
    expect(extractServices('New specs, records and dashboards', '')).toEqual([]);
  });

  it('複数形や記号つきでも検出する', () => {
    expect(extractServices('Shared VPCs, Lambda@Edge (EKS)', '')).toEqual(['Lambda', 'EKS', 'VPC']);
  });
});
