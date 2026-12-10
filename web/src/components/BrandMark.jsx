import React from 'react';

/**
 * Marca no topo do menu e na tela de login.
 * Cliente (white label): logo do cliente (ou o nome, se ainda não tem logo) e, embaixo, "by <plataforma>".
 * Sem cliente definido: a marca da própria plataforma.
 */
export default function BrandMark({ brand, variant = 'nav', href }) {
  const Tag = href ? 'a' : 'div';
  const cls = variant === 'login' ? 'login-brand' : 'brand';
  if (!brand || brand.isDefault) {
    return (
      <Tag className={cls} href={href} aria-label={href ? `${brand?.platform || 'Prospecção'}, início` : undefined}>
        {(!brand?.platform || brand.platform === 'Synch Search') && <img className="brand-mark" src="/synch-mark.svg" alt="" />}
        <span className="brand-name">{brand?.platform || 'Prospecção'}</span>
      </Tag>
    );
  }
  return (
    <Tag className={`${cls} client`} href={href} aria-label={href ? `${brand.name}, início` : undefined}>
      {brand.logoUrl ? <img className="brand-logo" src={brand.logoUrl} alt={brand.name} /> : <span className="brand-name">{brand.name}</span>}
      {brand.showBy !== false && <span className="brand-by">by <b>{brand.platform}</b></span>}
    </Tag>
  );
}
