package `in`.hypercode.smartretail.pos.printer

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

class HyperCodeThermalPrinterModule : Module() {
  private val ioExecutor = Executors.newSingleThreadExecutor()

  override fun definition() = ModuleDefinition {
    Name("HyperCodeThermalPrinter")

    Function("isNativeAvailable") {
      return@Function true
    }

    AsyncFunction("getPairedPrinters") {
      val adapter = getAuthorizedAdapter()
      @SuppressLint("MissingPermission")
      val bonded: Set<BluetoothDevice> = adapter.bondedDevices ?: emptySet()
      return@AsyncFunction bonded.map { device ->
        @SuppressLint("MissingPermission")
        val name = device.name ?: "Unknown Bluetooth Device"
        mapOf(
          "name" to name,
          "address" to device.address,
          "type" to when (device.type) {
            BluetoothDevice.DEVICE_TYPE_CLASSIC -> "BLUETOOTH_CLASSIC"
            BluetoothDevice.DEVICE_TYPE_LE -> "BLE"
            BluetoothDevice.DEVICE_TYPE_DUAL -> "DUAL"
            else -> "UNKNOWN"
          },
        )
      }
    }

    AsyncFunction("testConnection") { address: String, timeoutMs: Int ->
      val adapter = getAuthorizedAdapter()
      val device = findDevice(adapter, address)
      connectWithTimeout(adapter, device, timeoutMs).use {
        return@AsyncFunction true
      }
    }

    AsyncFunction("printBytes") { address: String, base64Bytes: String, timeoutMs: Int ->
      val payload = try {
        Base64.decode(base64Bytes, Base64.DEFAULT)
      } catch (e: IllegalArgumentException) {
        throw CodedException("INVALID_PAYLOAD", "Invalid ESC/POS byte payload.", e)
      }

      if (payload.isEmpty()) {
        throw CodedException("EMPTY_PAYLOAD", "ESC/POS payload is empty.", null)
      }

      val adapter = getAuthorizedAdapter()
      val device = findDevice(adapter, address)

      connectWithTimeout(adapter, device, timeoutMs).use { socket ->
        try {
          val out = socket.outputStream
          val chunkSize = 512
          var offset = 0
          while (offset < payload.size) {
            val len = minOf(chunkSize, payload.size - offset)
            out.write(payload, offset, len)
            out.flush()
            offset += len
            if (offset < payload.size) {
              Thread.sleep(20)
            }
          }
          Thread.sleep(100)
          return@AsyncFunction payload.size
        } catch (e: IOException) {
          throw CodedException(
            "PRINT_DISCONNECTED",
            "Printer disconnected during transmission: ${e.message ?: "IO error"}",
            e,
          )
        }
      }
    }
  }

  private fun getAuthorizedAdapter(): BluetoothAdapter {
    val context = appContext.reactContext
      ?: throw CodedException("NO_CONTEXT", "Android application context is unavailable.", null)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.BLUETOOTH_CONNECT,
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) {
        throw CodedException(
          "BLUETOOTH_PERMISSION_DENIED",
          "BLUETOOTH_CONNECT permission is required to access paired thermal printers.",
          null,
        )
      }
    }

    val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    val adapter = manager?.adapter
      ?: throw CodedException("BLUETOOTH_UNSUPPORTED", "Bluetooth hardware is not available on this device.", null)

    if (!adapter.isEnabled) {
      throw CodedException("BLUETOOTH_DISABLED", "Bluetooth is turned off. Please enable Bluetooth.", null)
    }

    return adapter
  }

  private fun findDevice(adapter: BluetoothAdapter, address: String): BluetoothDevice {
    val normalized = address.trim().uppercase()
    if (!BluetoothAdapter.checkBluetoothAddress(normalized)) {
      throw CodedException("INVALID_MAC_ADDRESS", "Invalid Bluetooth MAC address: $address", null)
    }
    return adapter.getRemoteDevice(normalized)
  }

  @SuppressLint("MissingPermission")
  private fun connectWithTimeout(
    adapter: BluetoothAdapter,
    device: BluetoothDevice,
    timeoutMs: Int,
  ): BluetoothSocket {
    if (adapter.isDiscovering) {
      adapter.cancelDiscovery()
    }

    val socket = try {
      device.createRfcommSocketToServiceRecord(SPP_UUID)
    } catch (e: IOException) {
      throw CodedException("SOCKET_CREATE_FAILED", "Failed to create Bluetooth SPP socket.", e)
    }

    val effectiveTimeout = timeoutMs.coerceIn(2000, 30000).toLong()
    val future = ioExecutor.submit<BluetoothSocket> {
      socket.connect()
      socket
    }

    return try {
      future.get(effectiveTimeout, TimeUnit.MILLISECONDS)
    } catch (e: TimeoutException) {
      future.cancel(true)
      try {
        socket.close()
      } catch (_: IOException) {}
      throw CodedException(
        "CONNECTION_TIMEOUT",
        "Timed out after ${effectiveTimeout}ms connecting to thermal printer ${device.address}.",
        e,
      )
    } catch (e: Exception) {
      try {
        socket.close()
      } catch (_: IOException) {}
      val msg = e.cause?.message ?: e.message ?: "Unable to connect to printer"
      throw CodedException("CONNECTION_FAILED", "Bluetooth printer connection failed: $msg", e)
    }
  }
}
