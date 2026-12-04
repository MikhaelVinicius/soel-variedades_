
package br.com.soel.sales;

public interface PaymentProvider {

    String mode();

    String initialStatus(String method);

    String confirmStatus(String current, boolean received);
}
