
package br.com.soel.fiscal;

public interface FiscalProvider {

    String environment();

    String issue(long saleId);
}
